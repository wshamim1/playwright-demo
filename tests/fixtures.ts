import { test as base, expect } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrdersPage } from './pages/OrdersPage';
import { ProductsPage } from './pages/ProductsPage';

type Fixtures = {
  resetDb: void;
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  ordersPage: OrdersPage;
  productsPage: ProductsPage;
};

export const test = base.extend<Fixtures>({
  // Runs automatically before every test: restores the seeded SQLite data.
  resetDb: [
    async ({ playwright, baseURL }, use) => {
      const ctx = await playwright.request.newContext({ baseURL });
      const res = await ctx.post('/api/test/reset');
      expect(res.status(), 'database reset').toBe(204);
      await ctx.dispose();
      await use();
    },
    { auto: true },
  ],
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  ordersPage: async ({ page }, use) => use(new OrdersPage(page)),
  productsPage: async ({ page }, use) => use(new ProductsPage(page)),
});

export { expect };

export const USERS = {
  admin: { email: 'admin@demo.com', password: 'password123', name: 'Alex Morgan' },
  viewer: { email: 'viewer@demo.com', password: 'viewer123', name: 'Val Chen' },
};

/** Seed data facts the tests rely on (see server/db.js). */
export const SEED = {
  orderCount: 20,
  statusCounts: { pending: 2, processing: 2, shipped: 4, delivered: 10, cancelled: 2 },
};
