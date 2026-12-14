import { type Page } from '@playwright/test';

export class ProductsPage {
  readonly cards;

  constructor(private readonly page: Page) {
    this.cards = page.getByTestId('product-card');
  }

  async goto() {
    await this.page.goto('/#/products');
  }

  card(sku: string) {
    return this.page.locator(`[data-testid="product-card"][data-sku="${sku}"]`);
  }

  stockBadge(sku: string) {
    return this.card(sku).getByTestId('stock-badge');
  }
}
