import { test, expect } from './fixtures';
import { VIEWER_STATE } from './auth-state';

// Signed in as the read-only "viewer" user.
test.use({ storageState: VIEWER_STATE });

test.describe('Viewer role (read-only)', () => {
  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.goto();
  });

  test('shows the viewer role in the header', async ({ page }) => {
    await expect(page.getByTestId('user-name')).toHaveText('Val Chen');
    await expect(page.getByTestId('user-role')).toHaveText('viewer');
  });

  test('cannot create or delete orders', async ({ page, ordersPage }) => {
    await expect(ordersPage.rows).toHaveCount(20);
    await expect(ordersPage.newOrderButton).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Delete ORD-/ })).toHaveCount(0);
  });

  test('order details are read-only', async ({ ordersPage }) => {
    await ordersPage.openDetails('ORD-1020'); // pending, so an admin could edit it
    await expect(ordersPage.detailDialog.getByLabel('Status')).toBeDisabled();
    await expect(ordersPage.detailDialog).toContainText('You have read-only access.');
  });

  test('API refuses writes from a viewer', async ({ page }) => {
    const res = await page.request.post('/api/orders', { data: { customerId: 1, productId: 1, quantity: 1 } });
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ error: 'Admin role required' });
  });
});
