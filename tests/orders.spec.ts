import { test, expect, SEED } from './fixtures';

const parseMoney = (text: string) => Number(text.replace(/[$,]/g, ''));

test.describe('Orders list', () => {
  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.goto();
  });

  test('shows all seeded orders, newest first', async ({ ordersPage }) => {
    await expect(ordersPage.rows).toHaveCount(SEED.orderCount);
    await expect(ordersPage.count).toHaveText(`${SEED.orderCount} orders`);
    await expect(ordersPage.rows.first()).toHaveAttribute('data-order-number', 'ORD-1020');
    await expect(ordersPage.rows.last()).toHaveAttribute('data-order-number', 'ORD-1001');
  });

  test('a row shows the order details', async ({ ordersPage }) => {
    const row = ordersPage.row('ORD-1013');
    await expect(row).toContainText('Cedar & Pine Co');
    await expect(row).toContainText('Standing Desk');
    await expect(row.getByTestId('order-total')).toHaveText('$1,497.00');
    await expect(row.getByTestId('order-status')).toHaveText('shipped');
  });

  test('search by customer name', async ({ ordersPage }) => {
    await ordersPage.search.fill('cedar');
    await expect(ordersPage.rows).toHaveCount(4);
    await expect(ordersPage.count).toHaveText('4 orders');
    for (const row of await ordersPage.rows.all()) {
      await expect(row).toContainText('Cedar & Pine Co');
    }
  });

  test('search by product name and order number', async ({ ordersPage }) => {
    await ordersPage.search.fill('Monitor');
    await expect(ordersPage.rows).toHaveCount(3);

    await ordersPage.search.fill('ORD-1007');
    await expect(ordersPage.rows).toHaveCount(1);
    await expect(ordersPage.count).toHaveText('1 order');
  });

  test('shows an empty state when nothing matches', async ({ ordersPage }) => {
    await ordersPage.search.fill('no such order');
    await expect(ordersPage.emptyState).toBeVisible();
    await expect(ordersPage.rows).toHaveCount(0);
    await expect(ordersPage.count).toHaveText('0 orders');
  });

  for (const [status, expected] of Object.entries(SEED.statusCounts)) {
    test(`filter by status: ${status}`, async ({ ordersPage }) => {
      await ordersPage.statusFilter.selectOption(status);
      await expect(ordersPage.rows).toHaveCount(expected);
      await expect(ordersPage.rows.getByTestId('order-status')).toHaveText(Array(expected).fill(status));
    });
  }

  test('search and status filter combine', async ({ ordersPage }) => {
    await ordersPage.statusFilter.selectOption('shipped');
    await ordersPage.search.fill('Blue Harbor');
    await expect(ordersPage.rows).toHaveCount(1);
    await expect(ordersPage.rows.first()).toHaveAttribute('data-order-number', 'ORD-1014');
  });

  test('sort by highest and lowest total', async ({ ordersPage }) => {
    await ordersPage.sort.selectOption({ label: 'Highest total' });
    await expect(ordersPage.rows.first()).toHaveAttribute('data-order-number', 'ORD-1013');

    const totals = (await ordersPage.rows.getByTestId('order-total').allTextContents()).map(parseMoney);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));

    await ordersPage.sort.selectOption({ label: 'Lowest total' });
    await expect(ordersPage.rows.first()).toHaveAttribute('data-order-number', 'ORD-1002');
  });

  test('sort by oldest first', async ({ ordersPage }) => {
    // Seeded orders were placed in order-number order, so oldest first is ORD-1001 … ORD-1020.
    const oldestFirst = Array.from({ length: SEED.orderCount }, (_, i) => `ORD-${1001 + i}`);

    await ordersPage.sort.selectOption({ label: 'Oldest first' });
    await expect(ordersPage.sort).toHaveValue('oldest');
    await expect.poll(() => ordersPage.orderNumbers()).toEqual(oldestFirst);
    await expect(ordersPage.count).toHaveText(`${SEED.orderCount} orders`);
  });

  test('oldest first combines with the status filter', async ({ ordersPage }) => {
    await ordersPage.sort.selectOption({ label: 'Oldest first' });
    await ordersPage.statusFilter.selectOption('shipped');
    await expect.poll(() => ordersPage.orderNumbers()).toEqual(['ORD-1011', 'ORD-1013', 'ORD-1014', 'ORD-1015']);
  });
});

test.describe('Create order', () => {
  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.goto();
  });

  test('admin creates a new order', async ({ page, ordersPage }) => {
    await ordersPage.createOrder('Blue Harbor Cafe', 'Wireless Mouse', 3);

    await expect(ordersPage.orderDialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Order ORD-1021 created' })).toBeVisible();
    await expect(ordersPage.count).toHaveText('21 orders');

    const row = ordersPage.rows.first();
    await expect(row).toHaveAttribute('data-order-number', 'ORD-1021');
    await expect(row).toContainText('Blue Harbor Cafe');
    await expect(row.getByTestId('order-total')).toHaveText('$74.97');
    await expect(row.getByTestId('order-status')).toHaveText('pending');
  });

  test('creating an order reduces product stock', async ({ ordersPage, productsPage }) => {
    await ordersPage.createOrder('Green Leaf Market', 'Wireless Mouse', 20);
    await expect(ordersPage.count).toHaveText('21 orders');

    await productsPage.goto();
    await expect(productsPage.stockBadge('MSE-001')).toHaveText('100 in stock');
  });

  test('total preview updates as the form changes', async ({ ordersPage }) => {
    await ordersPage.newOrderButton.click();
    await expect(ordersPage.totalPreview).toHaveText('$0.00');

    await ordersPage.selectProduct('Standing Desk');
    await expect(ordersPage.totalPreview).toHaveText('$499.00');

    await ordersPage.quantityInput.fill('2');
    await expect(ordersPage.totalPreview).toHaveText('$998.00');
  });

  test('shows validation errors for an empty form', async ({ ordersPage }) => {
    await ordersPage.newOrderButton.click();
    await ordersPage.quantityInput.fill('0');
    await ordersPage.createButton.click();

    await expect(ordersPage.orderDialog.getByText('Please select a customer')).toBeVisible();
    await expect(ordersPage.orderDialog.getByText('Please select a product')).toBeVisible();
    await expect(ordersPage.orderDialog.getByText('Quantity must be a whole number between 1 and 100')).toBeVisible();
    await expect(ordersPage.orderDialog).toBeVisible();
  });

  test('server rejects an order for an out-of-stock product', async ({ ordersPage }) => {
    await ordersPage.createOrder('Riverside Dental', 'USB-C Hub', 1);

    await expect(ordersPage.formError).toHaveText('Insufficient stock for USB-C Hub: 0 available, 1 requested');
    await expect(ordersPage.orderDialog).toBeVisible();

    await ordersPage.orderDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(ordersPage.count).toHaveText(`${SEED.orderCount} orders`);
  });

  test('cancel closes the dialog without creating an order', async ({ ordersPage }) => {
    await ordersPage.newOrderButton.click();
    await ordersPage.customerSelect.selectOption({ label: 'Pixel Forge Studio' });
    await ordersPage.orderDialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(ordersPage.orderDialog).toBeHidden();
    await expect(ordersPage.rows).toHaveCount(SEED.orderCount);
  });
});

test.describe('Order details and status', () => {
  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.goto();
  });

  test('view order details', async ({ ordersPage }) => {
    await ordersPage.openDetails('ORD-1004');

    const dialog = ordersPage.detailDialog;
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading')).toHaveText('Order ORD-1004');
    await expect(dialog.getByTestId('order-details')).toContainText('Pixel Forge Studio');
    await expect(dialog.getByTestId('order-details')).toContainText('3 × $329.99');
    await expect(dialog.getByTestId('detail-total')).toHaveText('$989.97');

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });

  test('update a pending order to shipped', async ({ page, ordersPage }) => {
    await ordersPage.openDetails('ORD-1020');
    await ordersPage.detailDialog.getByLabel('Status').selectOption('shipped');
    await ordersPage.detailDialog.getByRole('button', { name: 'Update status' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'ORD-1020 marked as shipped' })).toBeVisible();
    await expect(ordersPage.row('ORD-1020').getByTestId('order-status')).toHaveText('shipped');
  });

  test('delivered orders are read-only', async ({ ordersPage }) => {
    await ordersPage.openDetails('ORD-1001');

    await expect(ordersPage.detailDialog.getByLabel('Status')).toBeDisabled();
    await expect(ordersPage.detailDialog.getByRole('button', { name: 'Update status' })).toBeDisabled();
    await expect(ordersPage.detailDialog).toContainText('This order is delivered and can no longer be changed.');
  });

  test('cancelling an order puts its stock back', async ({ ordersPage, productsPage }) => {
    await ordersPage.openDetails('ORD-1019'); // 1 × Ergonomic Chair, pending
    await ordersPage.detailDialog.getByLabel('Status').selectOption('cancelled');
    await ordersPage.detailDialog.getByRole('button', { name: 'Update status' }).click();
    await expect(ordersPage.row('ORD-1019').getByTestId('order-status')).toHaveText('cancelled');

    await productsPage.goto();
    await expect(productsPage.stockBadge('CHR-005')).toHaveText('Low stock · 6');
  });
});

test.describe('Delete order', () => {
  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.goto();
  });

  test('confirming the dialog deletes the order', async ({ page, ordersPage }) => {
    page.once('dialog', async (dialog) => {
      expect(dialog.type()).toBe('confirm');
      expect(dialog.message()).toBe('Delete order ORD-1019? This cannot be undone.');
      await dialog.accept();
    });

    await page.getByRole('button', { name: 'Delete ORD-1019' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Order ORD-1019 deleted' })).toBeVisible();
    await expect(ordersPage.row('ORD-1019')).toHaveCount(0);
    await expect(ordersPage.count).toHaveText('19 orders');
  });

  test('dismissing the dialog keeps the order', async ({ page, ordersPage }) => {
    page.once('dialog', (dialog) => dialog.dismiss());

    await page.getByRole('button', { name: 'Delete ORD-1019' }).click();

    await expect(ordersPage.row('ORD-1019')).toBeVisible();
    await expect(ordersPage.count).toHaveText(`${SEED.orderCount} orders`);
  });
});
