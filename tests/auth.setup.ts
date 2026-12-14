import { test as setup, expect } from '@playwright/test';
import { ADMIN_STATE, VIEWER_STATE } from './auth-state';
import { LoginPage } from './pages/LoginPage';

const accounts = [
  { role: 'admin', email: 'admin@demo.com', password: 'password123', file: ADMIN_STATE },
  { role: 'viewer', email: 'viewer@demo.com', password: 'viewer123', file: VIEWER_STATE },
];

for (const { role, email, password, file } of accounts) {
  setup(`sign in as ${role}`, async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-role')).toHaveText(role);
    await page.context().storageState({ path: file });
  });
}
