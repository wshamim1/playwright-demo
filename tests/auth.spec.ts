import { test, expect, USERS } from './fixtures';

// These tests start signed out.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Authentication', () => {
  test('redirects signed-out visitors to the login page', async ({ page }) => {
    await page.goto('/#/orders');
    await expect(page).toHaveURL(/\/login\.html$/);
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  });

  test('admin can sign in and lands on the dashboard', async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.login(USERS.admin.email, USERS.admin.password);

    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByTestId('user-name')).toHaveText(USERS.admin.name);
    await expect(page.getByTestId('user-role')).toHaveText('admin');
    await expect(page).toHaveTitle('Dashboard · Orderly');
  });

  test('email is case-insensitive', async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.login('ADMIN@Demo.com', USERS.admin.password);
    await expect(page.getByTestId('user-name')).toHaveText(USERS.admin.name);
  });

  test('shows an error for a wrong password', async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.login(USERS.admin.email, 'wrong-password');

    await expect(loginPage.error).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login\.html$/);
    await expect(loginPage.submit).toBeEnabled();
  });

  test('requires both email and password', async ({ loginPage }) => {
    await loginPage.goto();
    await loginPage.submit.click();
    await expect(loginPage.error).toHaveText('Please enter your email and password.');
  });

  test('user can log out', async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.login(USERS.admin.email, USERS.admin.password);
    await expect(page.getByTestId('user-name')).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login\.html$/);

    // The session is gone: the app sends us back to the login page.
    await page.goto('/');
    await expect(page).toHaveURL(/\/login\.html$/);
  });
});
