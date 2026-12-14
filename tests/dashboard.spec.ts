import { test, expect, SEED } from './fixtures';

const money = (cents: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

test.describe('Dashboard', () => {
  test.beforeEach(async ({ dashboardPage }) => {
    await dashboardPage.goto();
  });

  test('shows KPI cards for the seeded data', async ({ dashboardPage }) => {
    await expect(dashboardPage.kpiValue('revenue')).toHaveText('$10,494.08');
    await expect(dashboardPage.kpiValue('orders')).toHaveText(String(SEED.orderCount));
    await expect(dashboardPage.kpiValue('average')).toHaveText('$583.00');
    await expect(dashboardPage.kpiValue('open')).toHaveText('4');
  });

  test('KPI values match the stats API', async ({ page, dashboardPage }) => {
    const stats = await (await page.request.get('/api/stats')).json();

    await expect(dashboardPage.kpiValue('revenue')).toHaveText(money(stats.revenueCents));
    await expect(dashboardPage.kpiValue('orders')).toHaveText(String(stats.orderCount));
    await expect(dashboardPage.kpiValue('average')).toHaveText(money(stats.averageOrderCents));
    await expect(dashboardPage.kpiValue('open')).toHaveText(String(stats.openCount));
  });

  test('sales chart has one bar per month', async ({ dashboardPage }) => {
    await expect(dashboardPage.salesChartBars).toHaveCount(6);
    await expect(dashboardPage.salesChartBars.locator('.bar-label')).toHaveText([
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ]);
  });

  test('lists top products by revenue', async ({ dashboardPage }) => {
    await expect(dashboardPage.topProducts).toHaveCount(5);
    await expect(dashboardPage.topProducts.first()).toContainText('Standing Desk');
    await expect(dashboardPage.topProducts.first()).toContainText('$3,992.00');
  });

  test('shows the five most recent orders, newest first', async ({ dashboardPage }) => {
    await expect(dashboardPage.recentOrderRows).toHaveCount(5);
    await expect(dashboardPage.recentOrderRows.locator('td:first-child')).toHaveText([
      'ORD-1020', 'ORD-1019', 'ORD-1018', 'ORD-1017', 'ORD-1016',
    ]);
  });

  test('"View all orders" link opens the orders page', async ({ page }) => {
    await page.getByRole('link', { name: 'View all orders →' }).click();
    await expect(page).toHaveURL(/#\/orders$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Orders');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Orders' }))
      .toHaveAttribute('aria-current', 'page');
  });

  test('KPIs update after an order is created through the API', async ({ page, dashboardPage }) => {
    // Arrange data through the API, then check the UI: faster than clicking through forms.
    const res = await page.request.post('/api/orders', { data: { customerId: 1, productId: 4, quantity: 1 } });
    expect(res.status()).toBe(201);

    await page.reload();
    await expect(dashboardPage.kpiValue('orders')).toHaveText('21');
    await expect(dashboardPage.kpiValue('open')).toHaveText('5');
    await expect(dashboardPage.kpiValue('revenue')).toHaveText('$10,993.08'); // + $499.00
  });
});
