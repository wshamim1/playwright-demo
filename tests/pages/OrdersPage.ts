import { expect, type Locator, type Page } from '@playwright/test';

export class OrdersPage {
  readonly search: Locator;
  readonly statusFilter: Locator;
  readonly sort: Locator;
  readonly rows: Locator;
  readonly count: Locator;
  readonly emptyState: Locator;
  readonly newOrderButton: Locator;

  // New order dialog
  readonly orderDialog: Locator;
  readonly customerSelect: Locator;
  readonly productSelect: Locator;
  readonly quantityInput: Locator;
  readonly totalPreview: Locator;
  readonly createButton: Locator;
  readonly formError: Locator;

  // Detail dialog
  readonly detailDialog: Locator;

  constructor(private readonly page: Page) {
    this.search = page.getByRole('searchbox', { name: 'Search orders' });
    this.statusFilter = page.getByLabel('Filter by status');
    this.sort = page.getByLabel('Sort orders');
    this.rows = page.getByTestId('order-row');
    this.count = page.getByTestId('order-count');
    this.emptyState = page.getByTestId('orders-empty');
    this.newOrderButton = page.getByRole('button', { name: '+ New order' });

    this.orderDialog = page.getByRole('dialog', { name: 'New order' });
    this.customerSelect = this.orderDialog.getByLabel('Customer');
    this.productSelect = this.orderDialog.getByLabel('Product');
    this.quantityInput = this.orderDialog.getByLabel('Quantity');
    this.totalPreview = this.orderDialog.getByTestId('order-total-preview');
    this.createButton = this.orderDialog.getByRole('button', { name: 'Create order' });
    this.formError = this.orderDialog.getByRole('alert');

    this.detailDialog = page.getByRole('dialog', { name: /^Order ORD-/ });
  }

  async goto() {
    await this.page.goto('/#/orders');
    // The count label is empty until the orders have loaded.
    await expect(this.count).toHaveText(/^\d+ orders?$/);
  }

  row(orderNumber: string) {
    return this.page.locator(`[data-testid="order-row"][data-order-number="${orderNumber}"]`);
  }

  orderNumbers() {
    return this.rows.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-order-number')));
  }

  async createOrder(customer: string, product: RegExp | string, quantity: number) {
    await this.newOrderButton.click();
    await this.customerSelect.selectOption({ label: customer });
    await this.selectProduct(product);
    await this.quantityInput.fill(String(quantity));
    await this.createButton.click();
  }

  /** Product options include price and stock text, so match by the start of the label. */
  async selectProduct(name: RegExp | string) {
    const pattern = typeof name === 'string' ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} —`) : name;
    const value = await this.productSelect
      .locator('option')
      .filter({ hasText: pattern })
      .first()
      .getAttribute('value');
    await this.productSelect.selectOption(value!);
  }

  async openDetails(orderNumber: string) {
    await this.page.getByRole('button', { name: `View ${orderNumber}` }).click();
  }
}
