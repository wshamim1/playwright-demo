import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

export function hashPassword(password) {
  // Demo-only hashing. Use bcrypt/argon2 with a salt in a real application.
  return crypto.createHash('sha256').update(password).digest('hex');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'viewer'))
);
CREATE TABLE IF NOT EXISTS customers (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  city  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  sku         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  stock       INTEGER NOT NULL CHECK (stock >= 0)
);
CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number     TEXT NOT NULL UNIQUE,
  customer_id      INTEGER NOT NULL REFERENCES customers(id),
  product_id       INTEGER NOT NULL REFERENCES products(id),
  quantity         INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('pending','processing','shipped','delivered','cancelled')),
  created_at       TEXT NOT NULL
);
`;

const USERS = [
  ['Alex Morgan', 'admin@demo.com', 'password123', 'admin'],
  ['Val Chen', 'viewer@demo.com', 'viewer123', 'viewer'],
];

const CUSTOMERS = [
  ['Cedar & Pine Co', 'orders@cedarpine.example', 'Portland'],
  ['Blue Harbor Cafe', 'hello@blueharbor.example', 'Seattle'],
  ['Summit Outdoor Supply', 'buying@summitoutdoor.example', 'Denver'],
  ['Pixel Forge Studio', 'team@pixelforge.example', 'Austin'],
  ['Green Leaf Market', 'ops@greenleaf.example', 'Chicago'],
  ['Riverside Dental', 'admin@riversidedental.example', 'Boston'],
];

const PRODUCTS = [
  ['MSE-001', 'Wireless Mouse', 'Electronics', 2499, 120],
  ['KBD-002', 'Mechanical Keyboard', 'Electronics', 8999, 45],
  ['MON-003', '27" 4K Monitor', 'Electronics', 32999, 8],
  ['DSK-004', 'Standing Desk', 'Furniture', 49900, 15],
  ['CHR-005', 'Ergonomic Chair', 'Furniture', 27900, 5],
  ['LMP-006', 'LED Desk Lamp', 'Accessories', 3999, 60],
  ['HUB-007', 'USB-C Hub', 'Accessories', 4999, 0],
];

// [customerId, productId, quantity, status, date]
const ORDERS = [
  [1, 1, 10, 'delivered', '2026-07-03'],
  [2, 6, 4, 'delivered', '2026-07-12'],
  [3, 4, 2, 'delivered', '2026-07-25'],
  [4, 3, 3, 'delivered', '2026-08-02'],
  [5, 2, 5, 'cancelled', '2026-08-14'],
  [6, 5, 2, 'delivered', '2026-08-21'],
  [1, 2, 6, 'delivered', '2026-09-05'],
  [2, 1, 15, 'delivered', '2026-09-11'],
  [3, 5, 4, 'delivered', '2026-09-28'],
  [4, 4, 1, 'delivered', '2026-10-04'],
  [5, 6, 12, 'shipped', '2026-10-15'],
  [6, 3, 2, 'cancelled', '2026-10-22'],
  [1, 4, 3, 'shipped', '2026-11-02'],
  [2, 2, 2, 'shipped', '2026-11-09'],
  [3, 1, 25, 'shipped', '2026-11-17'],
  [4, 7, 6, 'delivered', '2026-11-24'],
  [5, 3, 1, 'processing', '2026-12-01'],
  [6, 6, 8, 'processing', '2026-12-05'],
  [1, 5, 1, 'pending', '2026-12-09'],
  [2, 4, 2, 'pending', '2026-12-12'],
];

export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seed(db) {
  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
  for (const [name, email, pw, role] of USERS) insertUser.run(name, email, hashPassword(pw), role);

  const insertCustomer = db.prepare('INSERT INTO customers (name, email, city) VALUES (?, ?, ?)');
  for (const c of CUSTOMERS) insertCustomer.run(...c);

  const insertProduct = db.prepare(
    'INSERT INTO products (sku, name, category, price_cents, stock) VALUES (?, ?, ?, ?, ?)'
  );
  for (const p of PRODUCTS) insertProduct.run(...p);

  const insertOrder = db.prepare(
    `INSERT INTO orders (order_number, customer_id, product_id, quantity, unit_price_cents, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  ORDERS.forEach(([customerId, productId, qty, status, date], i) => {
    const price = PRODUCTS[productId - 1][3];
    insertOrder.run(`ORD-${1001 + i}`, customerId, productId, qty, price, status, `${date}T10:00:00.000Z`);
  });
}

export function resetDb(db) {
  transaction(db, () => {
    db.exec(`
      DELETE FROM orders; DELETE FROM products; DELETE FROM customers; DELETE FROM users;
      DELETE FROM sqlite_sequence;
    `);
    seed(db);
  });
}

export function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n === 0) resetDb(db);
  return db;
}
