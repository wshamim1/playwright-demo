// Orderly – tiny vanilla-JS single page app (hash routing).

const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
const FINAL_STATUSES = ['delivered', 'cancelled'];
const TITLES = { dashboard: 'Dashboard', orders: 'Orders', products: 'Products' };

const state = { user: null, products: [], customers: [], renderId: 0, ordersRequestId: 0 };
const filters = { search: '', status: '', sort: 'newest' };

const $ = (sel, root = document) => root.querySelector(sel);
const view = () => $('#view');
const isAdmin = () => state.user?.role === 'admin';

// ---------- helpers ----------
const moneyFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (cents) => moneyFmt.format(cents / 100);
const compactMoney = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
const date = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (ym) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const statusBadge = (s) => `<span class="status status-${s}" data-testid="order-status">${s}</span>`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    location.href = '/login.html';
    throw new Error('Not authenticated');
  }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.fields = data?.fields;
    throw err;
  }
  return data;
}

function toast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = message;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 4000);
}

// ---------- routing ----------
const routes = { dashboard: renderDashboard, orders: renderOrders, products: renderProducts };

function route() {
  const name = location.hash.replace(/^#\/?/, '');
  const current = routes[name] ? name : 'dashboard';
  document.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.view === current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('#page-title').textContent = TITLES[current];
  document.title = `${TITLES[current]} · Orderly`;
  const renderId = ++state.renderId;
  routes[current](renderId).catch((err) => toast(err.message, 'error'));
}

// ---------- dashboard ----------
function kpi(label, value, testId, hint) {
  return `<section class="card kpi" data-testid="${testId}">
    <div class="label">${label}</div>
    <div class="value" data-testid="kpi-value">${value}</div>
    <div class="hint">${hint}</div>
  </section>`;
}

async function renderDashboard(renderId) {
  view().innerHTML = '<p class="muted">Loading…</p>';
  const s = await api('/api/stats');
  if (renderId !== state.renderId) return;

  const maxMonth = Math.max(1, ...s.salesByMonth.map((m) => m.revenueCents));
  const maxProduct = Math.max(1, ...s.topProducts.map((p) => p.revenueCents));

  view().innerHTML = `
    <div class="kpis">
      ${kpi('Total revenue', money(s.revenueCents), 'kpi-revenue', 'Excludes cancelled orders')}
      ${kpi('Orders', s.orderCount, 'kpi-orders', `${s.cancelledCount} cancelled`)}
      ${kpi('Average order value', money(s.averageOrderCents), 'kpi-average', 'Per non-cancelled order')}
      ${kpi('Open orders', s.openCount, 'kpi-open', 'Pending or processing')}
    </div>

    <div class="grid-2">
      <section class="card">
        <h2>Sales by month</h2>
        <div class="chart" data-testid="sales-chart" role="img" aria-label="Monthly sales bar chart">
          ${s.salesByMonth
            .map(
              (m) => `<div class="bar-col" data-testid="month-bar" data-month="${m.month}">
                <span class="bar-value">${compactMoney(m.revenueCents)}</span>
                <div class="bar-track"><div class="bar" style="height:${(m.revenueCents / maxMonth) * 100}%"
                  title="${monthLabel(m.month)}: ${money(m.revenueCents)} (${plural(m.orders, 'order')})"></div></div>
                <span class="bar-label">${monthLabel(m.month)}</span>
              </div>`
            )
            .join('')}
        </div>
      </section>

      <section class="card">
        <h2>Top products</h2>
        <ol class="top-list" data-testid="top-products">
          ${s.topProducts
            .map(
              (p) => `<li>
                <span>${esc(p.name)}</span><strong>${money(p.revenueCents)}</strong>
                <div class="meter"><span style="width:${(p.revenueCents / maxProduct) * 100}%"></span></div>
                <span class="sub">${plural(p.unitsSold, 'unit')} sold</span>
              </li>`
            )
            .join('')}
        </ol>
      </section>
    </div>

    <section class="card">
      <div class="card-head"><h2>Recent orders</h2><a href="#/orders">View all orders →</a></div>
      <table data-testid="recent-orders">
        <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th class="num">Total</th><th>Date</th></tr></thead>
        <tbody>
          ${s.recentOrders
            .map(
              (o) => `<tr>
                <td class="order-link">${o.orderNumber}</td>
                <td>${esc(o.customerName)}</td>
                <td>${statusBadge(o.status)}</td>
                <td class="num">${money(o.totalCents)}</td>
                <td>${date(o.createdAt)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </section>`;
}

// ---------- orders ----------
async function renderOrders() {
  view().innerHTML = `
    <section class="card">
      <div class="toolbar">
        <input type="search" id="order-search" placeholder="Search order #, customer or product…"
               aria-label="Search orders" value="${esc(filters.search)}" />
        <select id="status-filter" aria-label="Filter by status">
          <option value="">All statuses</option>
          ${STATUSES.map((s) => `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
        </select>
        <select id="sort-select" aria-label="Sort orders">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="total_desc">Highest total</option>
          <option value="total_asc">Lowest total</option>
        </select>
        <span class="result-count" id="order-count" data-testid="order-count"></span>
        <span class="spacer"></span>
        ${isAdmin() ? '<button class="btn primary" id="new-order-btn">+ New order</button>' : ''}
      </div>
      <div class="table-wrap">
        <table data-testid="orders-table">
          <thead><tr>
            <th>Order</th><th>Customer</th><th>Product</th><th class="num">Qty</th>
            <th class="num">Total</th><th>Status</th><th>Date</th><th><span class="sr-only">Actions</span></th>
          </tr></thead>
          <tbody id="orders-body"></tbody>
        </table>
        <div class="empty" id="orders-empty" data-testid="orders-empty" hidden>
          No orders match your filters.
        </div>
      </div>
    </section>`;

  $('#status-filter').value = filters.status;
  $('#sort-select').value = filters.sort;

  let debounce;
  $('#order-search').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      filters.search = e.target.value;
      loadOrders();
    }, 250);
  });
  $('#status-filter').addEventListener('change', (e) => {
    filters.status = e.target.value;
    loadOrders();
  });
  $('#sort-select').addEventListener('change', (e) => {
    filters.sort = e.target.value;
    loadOrders();
  });
  $('#new-order-btn')?.addEventListener('click', openOrderForm);
  $('#orders-body').addEventListener('click', onOrderAction);

  await loadOrders();
}

async function loadOrders() {
  const requestId = ++state.ordersRequestId;
  const params = new URLSearchParams({ sort: filters.sort });
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.status) params.set('status', filters.status);

  const { orders } = await api(`/api/orders?${params}`);
  const body = $('#orders-body');
  if (requestId !== state.ordersRequestId || !body) return;

  body.innerHTML = orders
    .map(
      (o) => `<tr data-testid="order-row" data-order-number="${o.orderNumber}">
        <td class="order-link">${o.orderNumber}</td>
        <td>${esc(o.customerName)}<span class="cell-sub">${esc(o.customerCity)}</span></td>
        <td>${esc(o.productName)}<span class="cell-sub">${esc(o.productSku)}</span></td>
        <td class="num">${o.quantity}</td>
        <td class="num" data-testid="order-total">${money(o.totalCents)}</td>
        <td>${statusBadge(o.status)}</td>
        <td>${date(o.createdAt)}</td>
        <td><div class="row-actions">
          <button class="btn btn-sm" data-action="view" data-id="${o.id}" aria-label="View ${o.orderNumber}">View</button>
          ${
            isAdmin()
              ? `<button class="btn btn-sm btn-danger" data-action="delete" data-id="${o.id}"
                   data-number="${o.orderNumber}" aria-label="Delete ${o.orderNumber}">Delete</button>`
              : ''
          }
        </div></td>
      </tr>`
    )
    .join('');
  $('#orders-empty').hidden = orders.length > 0;
  $('#order-count').textContent = plural(orders.length, 'order');
}

async function onOrderAction(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  try {
    if (btn.dataset.action === 'view') await openOrderDetail(btn.dataset.id);
    if (btn.dataset.action === 'delete') {
      const number = btn.dataset.number;
      if (!confirm(`Delete order ${number}? This cannot be undone.`)) return;
      await api(`/api/orders/${btn.dataset.id}`, { method: 'DELETE' });
      toast(`Order ${number} deleted`);
      await loadOrders();
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- new order dialog ----------
function setupOrderForm() {
  const dialog = $('#order-dialog');
  const form = $('#order-form');
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  form.addEventListener('input', updateTotalPreview);
  form.addEventListener('submit', submitOrderForm);
}

async function openOrderForm() {
  const [{ customers }, { products }] = await Promise.all([api('/api/customers'), api('/api/products')]);
  state.customers = customers;
  state.products = products;

  $('#order-customer').innerHTML =
    '<option value="">Select a customer…</option>' +
    customers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#order-product').innerHTML =
    '<option value="">Select a product…</option>' +
    products
      .map(
        (p) =>
          `<option value="${p.id}">${esc(p.name)} — ${money(p.priceCents)} (${p.stock ? `${p.stock} in stock` : 'out of stock'})</option>`
      )
      .join('');

  $('#order-form').reset();
  clearFormErrors();
  updateTotalPreview();
  $('#order-dialog').showModal();
}

function updateTotalPreview() {
  const product = state.products.find((p) => String(p.id) === $('#order-product').value);
  const qty = Number($('#order-quantity').value);
  const total = product && Number.isInteger(qty) && qty > 0 ? product.priceCents * qty : 0;
  $('[data-testid="order-total-preview"]').textContent = money(total);
}

function clearFormErrors() {
  $('#order-form-error').hidden = true;
  document.querySelectorAll('#order-form .field-error').forEach((el) => (el.textContent = ''));
}

function showFieldErrors(fields) {
  for (const [name, message] of Object.entries(fields)) $(`#err-${name}`).textContent = message;
}

async function submitOrderForm(e) {
  e.preventDefault();
  clearFormErrors();
  const form = e.target;
  const payload = {
    customerId: form.customerId.value,
    productId: form.productId.value,
    quantity: form.quantity.value,
  };

  // client-side validation (mirrors the server rules)
  const fields = {};
  if (!payload.customerId) fields.customerId = 'Please select a customer';
  if (!payload.productId) fields.productId = 'Please select a product';
  const qty = Number(payload.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100) fields.quantity = 'Quantity must be a whole number between 1 and 100';
  if (Object.keys(fields).length) return showFieldErrors(fields);

  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    const { order } = await api('/api/orders', {
      method: 'POST',
      body: { customerId: Number(payload.customerId), productId: Number(payload.productId), quantity: qty },
    });
    $('#order-dialog').close();
    toast(`Order ${order.orderNumber} created`);
    if (location.hash === '#/orders') await loadOrders();
  } catch (err) {
    if (err.fields) showFieldErrors(err.fields);
    $('#order-form-error').textContent = err.message;
    $('#order-form-error').hidden = false;
  } finally {
    submit.disabled = false;
  }
}

// ---------- order detail dialog ----------
function setupDetailDialog() {
  const dialog = $('#detail-dialog');
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  $('#status-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = dialog.dataset.orderId;
    const status = $('#detail-status').value;
    try {
      const { order } = await api(`/api/orders/${id}`, { method: 'PATCH', body: { status } });
      toast(`${order.orderNumber} marked as ${order.status}`);
      dialog.close();
      await loadOrders();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

async function openOrderDetail(id) {
  const { order: o } = await api(`/api/orders/${id}`);
  const dialog = $('#detail-dialog');
  dialog.dataset.orderId = o.id;
  $('#detail-title').textContent = `Order ${o.orderNumber}`;
  $('#detail-fields').innerHTML = `
    <dt>Customer</dt><dd>${esc(o.customerName)}<span class="cell-sub">${esc(o.customerEmail)}</span></dd>
    <dt>Product</dt><dd>${esc(o.productName)} <span class="muted">(${esc(o.productSku)})</span></dd>
    <dt>Quantity</dt><dd>${o.quantity} × ${money(o.unitPriceCents)}</dd>
    <dt>Total</dt><dd data-testid="detail-total">${money(o.totalCents)}</dd>
    <dt>Status</dt><dd>${statusBadge(o.status)}</dd>
    <dt>Placed</dt><dd>${date(o.createdAt)}</dd>`;

  const select = $('#detail-status');
  select.innerHTML = STATUSES.map((s) => `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('');
  select.value = o.status;

  const isFinal = FINAL_STATUSES.includes(o.status);
  const editable = isAdmin() && !isFinal;
  select.disabled = !editable;
  $('#status-form [type=submit]').disabled = !editable;
  $('#detail-note').textContent = !isAdmin()
    ? 'You have read-only access.'
    : isFinal
      ? `This order is ${o.status} and can no longer be changed.`
      : '';
  dialog.showModal();
}

// ---------- products ----------
async function renderProducts(renderId) {
  view().innerHTML = '<p class="muted">Loading…</p>';
  const { products } = await api('/api/products');
  if (renderId !== state.renderId) return;

  const stockBadge = (n) =>
    n === 0
      ? '<span class="stock stock-out" data-testid="stock-badge">Out of stock</span>'
      : n < 10
        ? `<span class="stock stock-low" data-testid="stock-badge">Low stock · ${n}</span>`
        : `<span class="stock stock-ok" data-testid="stock-badge">${n} in stock</span>`;

  view().innerHTML = `<div class="product-grid">
    ${products
      .map(
        (p) => `<article class="card product-card" data-testid="product-card" data-sku="${p.sku}">
          <span class="category">${esc(p.category)}</span>
          <h3>${esc(p.name)}</h3>
          <span class="sku">${p.sku}</span>
          <div class="row"><span class="price">${money(p.priceCents)}</span>${stockBadge(p.stock)}</div>
        </article>`
      )
      .join('')}
  </div>`;
}

// ---------- boot ----------
async function init() {
  const { user } = await api('/api/me');
  state.user = user;
  $('#user-name').textContent = user.name;
  $('#user-role').textContent = user.role;
  $('#user-initials').textContent = user.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
  $('#logout-btn').addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST' });
    location.href = '/login.html';
  });
  setupOrderForm();
  setupDetailDialog();
  window.addEventListener('hashchange', route);
  route();
}

init().catch(() => {});
