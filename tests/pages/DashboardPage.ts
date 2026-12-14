import { type Locator, type Page } from '@playwright/test';

export class DashboardPage {
  readonly heading: Locator;
  readonly salesChartBars: Locator;
  readonly topProducts: Locator;
  readonly recentOrderRows: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.salesChartBars = page.getByTestId('sales-chart').getByTestId('month-bar');
    this.topProducts = page.getByTestId('top-products').getByRole('listitem');
    this.recentOrderRows = page.getByTestId('recent-orders').locator('tbody tr');
  }

  async goto() {
    await this.page.goto('/#/dashboard');
  }

  kpiValue(name: 'revenue' | 'orders' | 'average' | 'open') {
    return this.page.getByTestId(`kpi-${name}`).getByTestId('kpi-value');
  }
}
