import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUSES, hashPassword, resetDb, transaction } from './db.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FINAL_STATUSES = new Set(['delivered', 'cancelled']);

const ORDER_SELECT = `
  SELECT o.id, o.order_number AS orderNumber, o.quantity, o.unit_price_cents AS unitPriceCents,
         o.quantity * o.unit_price_cents AS totalCents, o.status, o.created_at AS createdAt,
         c.id AS customerId, c.name AS customerName, c.email AS customerEmail, c.city AS customerCity,
         p.id AS productId, p.name AS productName, p.sku AS productSku
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN products p ON p.id = o.product_id`;

const SORTS = {
  newest: 'o.created_at DESC, o.id DESC',
  oldest: 'o.created_at ASC, o.id ASC',
  total_desc: 'totalCents DESC, o.id DESC',
  total_asc: 'totalCents ASC, o.id ASC',
};

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim().split('='))
      .filter(([k]) => k)
      .map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])
  );
}

export function createApp(db, { enableTestRoutes = false } = {}) {
  const app = express();
  const sessions = new Map(); // sid -> userId

  app.use(express.json());
  app.use(express.static(publicDir));

  const getOrder = (id) => db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id);

  function requireAuth(req, res, next) {
    const sid = parseCookies(req.headers.cookie).sid;
    const userId = sid && sessions.get(sid);
    const user = userId && db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(userId);
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin role required' });
    next();
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // ---- Auth ---------------------------------------------------------------
  app.post('/api/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
    if (!user || user.password_hash !== hashPassword(String(password))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const sid = crypto.randomUUID();
    sessions.set(sid, user.id);
    res.cookie('sid', sid, { httpOnly: true, sameSite: 'lax', path: '/' });
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  });

  app.post('/api/logout', (req, res) => {
    sessions.delete(parseCookies(req.headers.cookie).sid);
    res.clearCookie('sid', { path: '/' });
    res.status(204).end();
  });

  app.get('/api/me', requireAuth, (req, res) => res.json({ user: req.user }));

  // ---- Catalog ------------------------------------------------------------
  app.get('/api/customers', requireAuth, (_req, res) => {
    res.json({ customers: db.prepare('SELECT id, name, email, city FROM customers ORDER BY name').all() });
  });

  app.get('/api/products', requireAuth, (_req, res) => {
    const products = db
      .prepare('SELECT id, sku, name, category, price_cents AS priceCents, stock FROM products ORDER BY id')
      .all();
    res.json({ products });
  });

  // ---- Orders -------------------------------------------------------------
  app.get('/api/orders', requireAuth, (req, res) => {
    const { search = '', status = '', sort = 'newest' } = req.query;
    if (status && !STATUSES.includes(status)) return res.status(400).json({ error: `Unknown status: ${status}` });
    if (!SORTS[sort]) return res.status(400).json({ error: `Unknown sort: ${sort}` });

    const where = [];
    const params = [];
    if (search.trim()) {
      where.push('(o.order_number LIKE ? OR c.name LIKE ? OR p.name LIKE ?)');
      const like = `%${search.trim()}%`;
      params.push(like, like, like);
    }
    if (status) {
      where.push('o.status = ?');
      params.push(status);
    }
    const sql = `${ORDER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${SORTS[sort]}`;
    res.json({ orders: db.prepare(sql).all(...params) });
  });

  app.get('/api/orders/:id', requireAuth, (req, res) => {
    const order = getOrder(Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json({ order });
  });

  app.post('/api/orders', requireAuth, requireAdmin, (req, res) => {
    const body = req.body ?? {};
    const customerId = Number(body.customerId);
    const productId = Number(body.productId);
    const quantity = Number(body.quantity);

    const customer = Number.isInteger(customerId) && db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
    const product = Number.isInteger(productId) && db.prepare('SELECT * FROM products WHERE id = ?').get(productId);

    const fields = {};
    if (!customer) fields.customerId = 'Please select a customer';
    if (!product) fields.productId = 'Please select a product';
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      fields.quantity = 'Quantity must be a whole number between 1 and 100';
    }
    if (Object.keys(fields).length) return res.status(400).json({ error: 'Validation failed', fields });

    if (product.stock < quantity) {
      return res.status(409).json({
        error: `Insufficient stock for ${product.name}: ${product.stock} available, ${quantity} requested`,
      });
    }

    const id = transaction(db, () => {
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO orders (order_number, customer_id, product_id, quantity, unit_price_cents, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'pending', ?)`
        )
        .run(`TMP-${crypto.randomUUID()}`, customerId, productId, quantity, product.price_cents, new Date().toISOString());
      const newId = Number(lastInsertRowid);
      db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run(`ORD-${1000 + newId}`, newId);
      db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(quantity, productId);
      return newId;
    });

    res.status(201).json({ order: getOrder(id) });
  });

  app.patch('/api/orders/:id', requireAuth, requireAdmin, (req, res) => {
    const { status } = req.body ?? {};
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(', ')}` });
    }
    const order = getOrder(Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (FINAL_STATUSES.has(order.status)) {
      return res.status(409).json({ error: `Order is already ${order.status} and cannot be changed` });
    }

    transaction(db, () => {
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);
      if (status === 'cancelled') {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(order.quantity, order.productId);
      }
    });
    res.json({ order: getOrder(order.id) });
  });

  app.delete('/api/orders/:id', requireAuth, requireAdmin, (req, res) => {
    const order = getOrder(Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'Order not found' });
    transaction(db, () => {
      db.prepare('DELETE FROM orders WHERE id = ?').run(order.id);
      if (order.status !== 'cancelled' && order.status !== 'delivered') {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(order.quantity, order.productId);
      }
    });
    res.status(204).end();
  });

  // ---- Dashboard stats ----------------------------------------------------
  app.get('/api/stats', requireAuth, (_req, res) => {
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS orderCount,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN quantity * unit_price_cents END), 0) AS revenueCents,
                SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS billableCount,
                SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelledCount,
                SUM(CASE WHEN status IN ('pending', 'processing') THEN 1 ELSE 0 END) AS openCount
         FROM orders`
      )
      .get();

    const salesByMonth = db
      .prepare(
        `SELECT substr(created_at, 1, 7) AS month, SUM(quantity * unit_price_cents) AS revenueCents, COUNT(*) AS orders
         FROM orders WHERE status != 'cancelled'
         GROUP BY month ORDER BY month DESC LIMIT 6`
      )
      .all()
      .reverse();

    const topProducts = db
      .prepare(
        `SELECT p.id, p.name, SUM(o.quantity) AS unitsSold, SUM(o.quantity * o.unit_price_cents) AS revenueCents
         FROM orders o JOIN products p ON p.id = o.product_id
         WHERE o.status != 'cancelled'
         GROUP BY p.id ORDER BY revenueCents DESC LIMIT 5`
      )
      .all();

    const recentOrders = db.prepare(`${ORDER_SELECT} ORDER BY o.created_at DESC, o.id DESC LIMIT 5`).all();

    res.json({
      revenueCents: totals.revenueCents,
      orderCount: totals.orderCount,
      cancelledCount: totals.cancelledCount ?? 0,
      openCount: totals.openCount ?? 0,
      averageOrderCents: totals.billableCount ? Math.round(totals.revenueCents / totals.billableCount) : 0,
      salesByMonth,
      topProducts,
      recentOrders,
    });
  });

  // ---- Test-only helpers --------------------------------------------------
  if (enableTestRoutes) {
    app.post('/api/test/reset', (_req, res) => {
      resetDb(db);
      res.status(204).end();
    });
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  return app;
}
