import { test, expect, USERS, SEED } from './fixtures';
import type { APIRequestContext } from '@playwright/test';

// Pure API tests: no browser page is opened. Start without cookies and sign in explicitly.
test.use({ storageState: { cookies: [], origins: [] } });

async function login(request: APIRequestContext, user = USERS.admin) {
  const res = await request.post('/api/login', { data: { email: user.email, password: user.password } });
  expect(res.ok()).toBeTruthy();
}

test.describe('Orders API', () => {
  test('requires authentication', async ({ request }) => {
    const res = await request.get('/api/orders');
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: 'Not authenticated' });
  });

  test('rejects bad credentials', async ({ request }) => {
    const res = await request.post('/api/login', { data: { email: USERS.admin.email, password: 'nope' } });
    expect(res.status()).toBe(401);
  });

  test('lists and filters orders', async ({ request }) => {
    await login(request);

    const all = await (await request.get('/api/orders')).json();
    expect(all.orders).toHaveLength(SEED.orderCount);

    const res = await request.get('/api/orders', { params: { status: 'shipped' } });
    const { orders } = await res.json();
    expect(orders).toHaveLength(SEED.statusCounts.shipped);
    expect(orders.every((o: { status: string }) => o.status === 'shipped')).toBe(true);
  });

  test('rejects an unknown status filter', async ({ request }) => {
    await login(request);
    const res = await request.get('/api/orders', { params: { status: 'lost' } });
    expect(res.status()).toBe(400);
  });

  test('creates an order and updates stock', async ({ request }) => {
    await login(request);

    const res = await request.post('/api/orders', { data: { customerId: 3, productId: 2, quantity: 4 } });
    expect(res.status()).toBe(201);
    const { order } = await res.json();
    expect(order).toMatchObject({
      orderNumber: 'ORD-1021',
      customerName: 'Summit Outdoor Supply',
      productName: 'Mechanical Keyboard',
      quantity: 4,
      totalCents: 4 * 8999,
      status: 'pending',
    });

    const { products } = await (await request.get('/api/products')).json();
    expect(products.find((p: { sku: string }) => p.sku === 'KBD-002').stock).toBe(41);
  });

  test('validates the order payload', async ({ request }) => {
    await login(request);
    const res = await request.post('/api/orders', { data: { customerId: 999, quantity: 500 } });
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({
      error: 'Validation failed',
      fields: {
        customerId: 'Please select a customer',
        productId: 'Please select a product',
        quantity: 'Quantity must be a whole number between 1 and 100',
      },
    });
  });

  test('returns 409 when stock is insufficient', async ({ request }) => {
    await login(request);
    const res = await request.post('/api/orders', { data: { customerId: 1, productId: 3, quantity: 9 } });
    expect(res.status()).toBe(409);
    expect((await res.json()).error).toContain('8 available, 9 requested');
  });

  test('final orders cannot change status', async ({ request }) => {
    await login(request);
    const res = await request.patch('/api/orders/1', { data: { status: 'pending' } });
    expect(res.status()).toBe(409);
    expect((await res.json()).error).toBe('Order is already delivered and cannot be changed');
  });

  test('deletes an order', async ({ request }) => {
    await login(request);
    expect((await request.delete('/api/orders/20')).status()).toBe(204);
    expect((await request.get('/api/orders/20')).status()).toBe(404);
  });

  test('viewer gets 403 on writes', async ({ request }) => {
    await login(request, USERS.viewer);
    expect((await request.patch('/api/orders/20', { data: { status: 'shipped' } })).status()).toBe(403);
    expect((await request.delete('/api/orders/20')).status()).toBe(403);
    expect((await request.get('/api/orders/20')).status()).toBe(200);
  });
});
