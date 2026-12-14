import { test, expect } from './fixtures';

test.describe('Products', () => {
  test.beforeEach(async ({ productsPage }) => {
    await productsPage.goto();
  });

  test('lists the product catalog', async ({ page, productsPage }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    await expect(productsPage.cards).toHaveCount(7);
    await expect(productsPage.card('DSK-004')).toContainText('Standing Desk');
    await expect(productsPage.card('DSK-004')).toContainText('$499.00');
  });

  test('stock badges reflect inventory levels', async ({ productsPage }) => {
    await expect(productsPage.stockBadge('MSE-001')).toHaveText('120 in stock');
    await expect(productsPage.stockBadge('MON-003')).toHaveText('Low stock · 8');
    await expect(productsPage.stockBadge('HUB-007')).toHaveText('Out of stock');
    await expect(productsPage.stockBadge('HUB-007')).toHaveClass(/stock-out/);
  });

  test('sidebar navigation between pages', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const name of ['Dashboard', 'Orders', 'Products']) {
      await nav.getByRole('link', { name }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });
});
