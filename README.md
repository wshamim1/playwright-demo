# Orderly — Playwright Demo

A small **orders & sales dashboard** (Node.js + Express + SQLite) with an end-to-end **Playwright** test suite.
Use it to learn Playwright on a realistic app: login, roles, tables, search, filters, forms, dialogs, and API tests.

---

## Contents

1. [Quick start](#1-quick-start)
2. [The app](#2-the-app)
3. [Architecture](#3-architecture)
4. [How the test setup works](#4-how-the-test-setup-works)
5. [Running tests](#5-running-tests)
6. [Test catalog](#6-test-catalog)
7. [Playwright concepts used here](#7-playwright-concepts-used-here)
8. [Writing a new test](#8-writing-a-new-test)
9. [Debugging failures](#9-debugging-failures)
10. [Playwright MCP (AI-driven browser)](#10-playwright-mcp-ai-driven-browser)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Quick start

**Requires Node.js 22.13 or newer.** The app uses Node's built-in `node:sqlite` module, so there is no native database driver to compile.

```bash
npm install                         # install Express + Playwright
npx playwright install chromium     # download the browser Playwright drives

npm start                           # run the app at http://localhost:3000
npm test                            # run the whole test suite (starts its own server)
```

Using Claude Code? The repo also includes a **Playwright MCP** server, so the assistant can drive a real browser against the app. See [section 10](#10-playwright-mcp-ai-driven-browser).

Demo accounts:

| Role   | Email             | Password      | Can do                                  |
|--------|-------------------|---------------|-----------------------------------------|
| Admin  | `admin@demo.com`  | `password123` | Everything: create, update, delete      |
| Viewer | `viewer@demo.com` | `viewer123`   | Read only                               |

---

## 2. The app

| Page          | URL             | What it shows                                                                 |
|---------------|-----------------|-------------------------------------------------------------------------------|
| **Login**     | `/login.html`   | Email/password form, error messages                                           |
| **Dashboard** | `/#/dashboard`  | KPI cards (revenue, orders, average order, open orders), monthly sales chart, top products, recent orders |
| **Orders**    | `/#/orders`     | Orders table with search, status filter, and sort. You can create an order, view its details, change its status, or delete it |
| **Products**  | `/#/products`   | Product catalog with stock badges (in stock / low stock / out of stock)       |

Business rules that the tests check:

- Revenue and average order value **exclude cancelled orders**.
- Creating an order **reduces the product's stock**. Cancelling or deleting an open order **puts the stock back**.
- You cannot order more than the stock available (the server returns **409**).
- **Delivered** and **cancelled** orders are final. Their status cannot change.
- Quantity must be a whole number from 1 to 100.
- Viewers cannot write anything. The UI hides the buttons, and the API returns **403**.

---

## 3. Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│  public/login.html      sign-in page                            │
│  public/index.html      app shell, dialogs                      │
│  public/app.js          vanilla JS single-page app (hash router)│
│  public/styles.css                                              │
└──────────────────────────────┬──────────────────────────────────┘
                               │ fetch() JSON + "sid" session cookie
┌──────────────────────────────▼──────────────────────────────────┐
│  server/index.js   reads PORT / DB_PATH / ENABLE_TEST_ROUTES    │
│  server/app.js     Express routes, auth, validation             │
│  server/db.js      schema, seed data, reset                     │
└──────────────────────────────┬──────────────────────────────────┘
                               │ node:sqlite
                     data/shop.db   (for `npm start`)
                     data/test.db   (for `npm test`)
```

### Project layout

```
playwright-demo/
├── server/
│   ├── index.js            # entry point
│   ├── app.js              # REST API + static files
│   ├── db.js               # SQLite schema + deterministic seed data
│   └── reset.js            # `npm run db:reset`
├── public/                 # frontend (no build step)
├── tests/
│   ├── auth.setup.ts       # signs in once per role, saves cookies
│   ├── auth-state.ts       # paths of the saved sign-in files
│   ├── fixtures.ts         # custom `test` with DB reset + page objects
│   ├── pages/              # Page Object Models
│   │   ├── LoginPage.ts
│   │   ├── DashboardPage.ts
│   │   ├── OrdersPage.ts
│   │   └── ProductsPage.ts
│   ├── auth.spec.ts        # login / logout
│   ├── dashboard.spec.ts   # KPIs, chart, recent orders
│   ├── orders.spec.ts      # list, search, filter, sort, create, status, delete
│   ├── products.spec.ts    # catalog, stock, navigation
│   ├── viewer.spec.ts      # read-only role
│   └── api.spec.ts         # REST API without a browser
├── .mcp.json               # Playwright MCP server for Claude Code (section 10)
└── playwright.config.ts
```

### Database

| Table       | Key columns                                                                 |
|-------------|------------------------------------------------------------------------------|
| `users`     | name, email, password_hash, role (`admin` \| `viewer`)                      |
| `customers` | name, email, city (6 rows)                                                  |
| `products`  | sku, name, category, price_cents, stock (7 rows)                            |
| `orders`    | order_number, customer_id, product_id, quantity, unit_price_cents, status, created_at (20 rows) |

Money is stored as **integer cents** to avoid rounding errors. The seed data is fixed: the same 20 orders (`ORD-1001`…`ORD-1020`, July–December 2026) every time. Tests can therefore assert exact values such as "revenue is $10,494.08".

### API

| Method | Path                  | Auth   | Notes                                                    |
|--------|-----------------------|--------|----------------------------------------------------------|
| POST   | `/api/login`          | —      | `{ email, password }` → sets `sid` cookie               |
| POST   | `/api/logout`         | —      |                                                          |
| GET    | `/api/me`             | any    | current user                                             |
| GET    | `/api/stats`          | any    | dashboard numbers                                        |
| GET    | `/api/orders`         | any    | `?search=&status=&sort=newest\|oldest\|total_desc\|total_asc` |
| GET    | `/api/orders/:id`     | any    | 404 if missing                                           |
| POST   | `/api/orders`         | admin  | `{ customerId, productId, quantity }` → 201 / 400 / 409  |
| PATCH  | `/api/orders/:id`     | admin  | `{ status }` → 200 / 400 / 409                           |
| DELETE | `/api/orders/:id`     | admin  | 204                                                      |
| GET    | `/api/products`, `/api/customers` | any |                                                |
| POST   | `/api/test/reset`     | —      | **Test mode only**: restores the seed data              |

---

## 4. How the test setup works

When you run `npm test`, this happens:

```
npx playwright test
   │
   ├─ 1. webServer        starts `server/index.js` on port 3100 with
   │                      DB_PATH=data/test.db and ENABLE_TEST_ROUTES=1
   │                      (waits for /api/health to answer)
   │
   ├─ 2. "setup" project  auth.setup.ts signs in as admin and as viewer
   │                      through the real login form and saves the cookies to
   │                      playwright/.auth/admin.json and viewer.json
   │
   └─ 3. "chromium"       runs every *.spec.ts, starting already signed in as admin.
        project           Before EACH test the auto fixture `resetDb`
                          calls POST /api/test/reset, so every test
                          starts with the same 20 orders.
```

Three design choices to know about:

- **A separate test database and port.** Tests never touch `data/shop.db`, so you can keep `npm start` running on port 3000 while tests run.
- **The database resets before every test.** Tests don't depend on each other and can run in any order. The cost is that they share one database, so `workers: 1` (one test at a time). The full suite still takes well under a minute.
- **Sign in once, reuse the cookies (`storageState`).** Most tests skip the login form. Only `auth.spec.ts` tests the login itself.

---

## 5. Running tests

| Command                                         | What it does                                            |
|-------------------------------------------------|---------------------------------------------------------|
| `npm test`                                      | Run everything headless                                 |
| `npm run test:ui`                               | **UI mode**: pick tests, watch them run, time-travel through steps (best for learning) |
| `npm run test:headed`                           | Run with a visible browser window                       |
| `npm run test:report`                           | Open the HTML report from the last run                  |
| `npx playwright test tests/orders.spec.ts`      | Run one file                                            |
| `npx playwright test -g "creates a new order"`  | Run tests whose title matches                           |
| `npx playwright test tests/orders.spec.ts:82`   | Run the test at a given line                            |
| `npx playwright test --debug`                   | Step through with the Playwright Inspector              |
| `npx playwright test --repeat-each=5`           | Repeat tests to catch flakiness                         |
| `npx playwright codegen localhost:3000`         | Click around the app and get test code recorded for you |

In VS Code, install the **Playwright Test for VS Code** extension. It lets you run and debug single tests from the gutter and pick locators.

To run in Firefox and Safari (WebKit) too, uncomment those projects in `playwright.config.ts` and run `npx playwright install`.

---

## 6. Test catalog

There are **54 tests**, plus 2 setup steps.

### `auth.spec.ts` — Authentication (starts signed out)

| Test | Checks |
|------|--------|
| redirects signed-out visitors to the login page | Protected pages send you to `/login.html` |
| admin can sign in and lands on the dashboard | Name, role and page title after login |
| email is case-insensitive | `ADMIN@Demo.com` works |
| shows an error for a wrong password | Error alert, stays on login page |
| requires both email and password | Client-side validation message |
| user can log out | Session ends and the app is protected again |

### `dashboard.spec.ts` — Dashboard

| Test | Checks |
|------|--------|
| shows KPI cards for the seeded data | Exact revenue, orders, average, open orders |
| KPI values match the stats API | The UI shows what `/api/stats` returns |
| sales chart has one bar per month | 6 bars labelled Jul–Dec |
| lists top products by revenue | Top 5, Standing Desk first |
| shows the five most recent orders, newest first | Order and contents of the table |
| "View all orders" link opens the orders page | Navigation and active menu link |
| KPIs update after an order is created through the API | Creates data through the API, then checks the UI |

### `orders.spec.ts` — Orders

| Group | Test | Checks |
|-------|------|--------|
| List | shows all seeded orders, newest first | 20 rows, default sort |
| List | a row shows the order details | Customer, product, total, status in one row |
| List | search by customer name | 4 Cedar & Pine orders |
| List | search by product name and order number | Search matches several columns |
| List | shows an empty state when nothing matches | "No orders match" message |
| List | filter by status: pending / processing / shipped / delivered / cancelled | **One data-driven test per status** (5 tests) |
| List | search and status filter combine | Both filters apply together |
| List | sort by highest and lowest total | Sorted order checked programmatically |
| Create | admin creates a new order | Dialog, toast, new row `ORD-1021` at the top |
| Create | creating an order reduces product stock | Effect shows on the Products page |
| Create | total preview updates as the form changes | Live price calculation |
| Create | shows validation errors for an empty form | Field-level errors |
| Create | server rejects an order for an out-of-stock product | Server error (409) shown in the form |
| Create | cancel closes the dialog without creating an order | Nothing is saved |
| Details | view order details | Detail dialog contents, close button |
| Details | update a pending order to shipped | Status change and toast |
| Details | delivered orders are read-only | Disabled controls and explanation |
| Details | cancelling an order puts its stock back | Stock goes back up |
| Delete | confirming the dialog deletes the order | Handles the browser `confirm()` and checks its message |
| Delete | dismissing the dialog keeps the order | Cancelling the `confirm()` deletes nothing |

### `products.spec.ts` — Products

| Test | Checks |
|------|--------|
| lists the product catalog | 7 cards with name and price |
| stock badges reflect inventory levels | In stock / Low stock / Out of stock |
| sidebar navigation between pages | Each menu link and its `aria-current` |

### `viewer.spec.ts` — Read-only role (signed in as viewer)

| Test | Checks |
|------|--------|
| shows the viewer role in the header | Viewer name and role |
| cannot create or delete orders | Write buttons are not shown |
| order details are read-only | Status control disabled |
| API refuses writes from a viewer | The server returns 403 even if the UI is bypassed |

### `api.spec.ts` — REST API (no browser page)

| Test | Checks |
|------|--------|
| requires authentication | 401 without a session |
| rejects bad credentials | 401 on wrong password |
| lists and filters orders | Response shape and filtering |
| rejects an unknown status filter | 400 |
| creates an order and updates stock | 201, response body, stock change |
| validates the order payload | 400 with field errors |
| returns 409 when stock is insufficient | Stock rule |
| final orders cannot change status | 409 on a delivered order |
| deletes an order | 204, then 404 |
| viewer gets 403 on writes | Role check, reads still allowed |

---

## 7. Playwright concepts used here

Each concept below points to a file where you can see it in use.

### Locators: find elements the way a user would

```ts
page.getByRole('button', { name: 'Sign in' })        // preferred: accessible role + name
page.getByLabel('Email')                             // form fields by their <label>
page.getByText('Please select a customer')
page.getByTestId('order-row')                        // data-testid, for things with no good role
```

The app was written with test IDs and accessible labels, so tests rarely need CSS selectors. To find a locator, use `npx playwright codegen` or the "Pick locator" button in UI mode.

### Assertions that wait

```ts
await expect(ordersPage.rows).toHaveCount(4);
await expect(row.getByTestId('order-status')).toHaveText('shipped');
```

`expect(locator)` retries until it passes or times out (5 s by default). That's why there are no `waitForTimeout` sleeps, even with the search box's 250 ms debounce.

### Page Object Model — `tests/pages/`

Each page's locators and actions live in one class. When the UI changes, you update one file instead of every test:

```ts
await ordersPage.createOrder('Blue Harbor Cafe', 'Wireless Mouse', 3);
```

### Custom fixtures — `tests/fixtures.ts`

`test` is extended with:

- `resetDb` (**auto** fixture): runs before every test without being asked for.
- `loginPage`, `ordersPage`, … : page objects passed straight into tests.

```ts
test('...', async ({ page, ordersPage, productsPage }) => { ... });
```

Always import `test` and `expect` from `./fixtures`, not from `@playwright/test`.

### Authentication with `storageState` — `auth.setup.ts`

The setup project signs in once and saves the cookies. Tests choose an identity with `test.use`:

```ts
test.use({ storageState: VIEWER_STATE });                   // signed in as viewer
test.use({ storageState: { cookies: [], origins: [] } });   // signed out
```

### Browser dialogs — `orders.spec.ts`

`confirm()` pop-ups have to be handled **before** the click that opens them:

```ts
page.once('dialog', (dialog) => dialog.accept());
await page.getByRole('button', { name: 'Delete ORD-1019' }).click();
```

### API testing — `api.spec.ts`

The `request` fixture sends HTTP requests without a browser. `page.request` shares the page's cookies. That makes it a quick way to set up data before a UI test (see `dashboard.spec.ts`).

### Data-driven tests

```ts
for (const [status, expected] of Object.entries(SEED.statusCounts)) {
  test(`filter by status: ${status}`, async ({ ordersPage }) => { ... });
}
```

### Failure evidence — `playwright.config.ts`

On failure, Playwright keeps a **screenshot**, a **video** and a **trace**.

---

## 8. Writing a new test

1. Pick the spec file for the feature, or create `tests/<feature>.spec.ts`.
2. Import from the fixtures:
   ```ts
   import { test, expect } from './fixtures';
   ```
3. Use a page object. If you need a new locator or action, add it to the page class.
4. Follow **Arrange → Act → Assert**:
   ```ts
   test('filtering by shipped shows only shipped orders', async ({ ordersPage }) => {
     await ordersPage.goto();                                   // arrange
     await ordersPage.statusFilter.selectOption('shipped');     // act
     await expect(ordersPage.rows).toHaveCount(4);              // assert
   });
   ```
5. Run it in UI mode (`npm run test:ui`) and watch it pass.

Tips:

- Rely on the seed data. Every test starts from the same 20 orders, so exact numbers are safe to assert.
- Set up slow preconditions through the API (`page.request.post(...)`) and keep the UI clicks for the behaviour under test.
- Don't use `page.waitForTimeout()`. Use web-first assertions (`await expect(...)`), which wait on their own.
- Prefer `getByRole` / `getByLabel`. If you need a `data-testid`, add it to the HTML in `public/`.
- If you add seed data in `server/db.js`, update `SEED` in `tests/fixtures.ts` and any hard-coded numbers.

---

## 9. Debugging failures

1. **Open the report:** `npm run test:report`. Each failed test shows its error, a screenshot and a video.
2. **Open the trace:** click the trace in the report, or run `npx playwright show-trace test-results/<test>/trace.zip`. The trace shows a DOM snapshot for every step, network calls and console logs. It is usually the fastest way to see what went wrong.
3. **Step through:** `npx playwright test -g "test name" --debug`.
4. **Watch it:** `npm run test:ui` or `--headed`.
5. **Pause in code:** add `await page.pause();` where you want to stop.

---

## 10. Playwright MCP (AI-driven browser)

[Playwright MCP](https://github.com/microsoft/playwright-mcp) is a **Model Context Protocol** server. It gives an AI assistant such as Claude Code a real browser to control. The assistant reads the page's **accessibility snapshot** (roles, names, text) rather than screenshots, so it targets elements the way `getByRole` does.

### How it differs from the test suite

| | Playwright Test (`npm test`) | Playwright MCP |
|---|---|---|
| Who drives the browser | Your test code | The AI assistant, in response to your prompts |
| Repeatable | Yes, runs the same way in CI | No, it's interactive |
| Good for | Regression checks | Exploring the app, reproducing bugs, **writing new tests**, debugging failures |

Use MCP to explore and write tests, and keep the results as normal `*.spec.ts` files.

### Setup (already done in this repo)

The server is configured in [`.mcp.json`](.mcp.json) at the project root:

```json
{
  "mcpServers": {
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest", "--isolated",
               "--viewport-size", "1440x900", "--output-dir", "playwright/mcp-output"]
    }
  }
}
```

| Option | Why |
|--------|-----|
| `--isolated` | Each session starts with a clean browser profile, so no logins carry over between sessions |
| `--viewport-size 1440x900` | Same desktop size every time |
| `--output-dir playwright/mcp-output` | Where screenshots and PDFs go (ignored by git) |

Other useful options: `--headless` (no visible window), `--browser firefox|webkit|msedge`, `--caps vision,pdf`, and `--save-trace` (record a trace for the trace viewer). Run `npx @playwright/mcp@latest --help` for the full list.

The first time you open Claude Code in this folder:

1. Start (or restart) Claude Code in this project.
2. When it asks about the project MCP server **playwright**, approve it.
3. Check with `/mcp` inside Claude Code, or `claude mcp list` in a terminal. `playwright` should show as connected.

It uses your installed Google Chrome by default. If Chrome is missing, install it, ask the assistant to run its `browser_install` tool, or switch browsers with `--browser firefox|webkit|msedge`.

**Other editors:** the same server block works for VS Code (Copilot) in `.vscode/mcp.json` under a `"servers"` key, and for Cursor in `.cursor/mcp.json`.

### Using it

Start the app first, because MCP connects to a running server:

```bash
npm start    # http://localhost:3000
```

Then ask Claude Code in plain language. For example:

- *"Use Playwright MCP to open http://localhost:3000, sign in as admin@demo.com / password123, and tell me the dashboard KPI values."*
- *"Create an order for Riverside Dental, 2 standing desks, then check the Products page and confirm the stock went down."*
- *"Sign in as the viewer and check whether any write actions are still reachable."*
- *"Explore the Orders page and write a new Playwright test in tests/orders.spec.ts for sorting oldest-first. Use the existing OrdersPage page object and fixtures, then run it."*
- *"The test 'cancelling an order puts its stock back' fails. Reproduce it in the browser and find out why."*

Behind the scenes the assistant calls tools such as `browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_select_option`, `browser_handle_dialog`, `browser_take_screenshot` and `browser_console_messages`.

### Tips

- If you ask it to change data, run `npm run db:reset` afterwards to get the seed data back.
- Ask for tests that follow this repo's conventions: import from `./fixtures`, use page objects, prefer `getByRole`/`getByLabel`, and no `waitForTimeout`.
- Always run a generated test with `npx playwright test` before you trust it.

---

## 11. Troubleshooting

| Problem | Fix |
|---------|-----|
| `Executable doesn't exist … chromium` | Run `npx playwright install chromium` |
| `No such built-in module: node:sqlite` | Upgrade Node to 22.13 or newer (`node -v`) |
| Port 3100 already in use | Stop the old server, or change `PORT` in `playwright.config.ts` |
| Tests see stale data while a server is still running | Locally the config reuses a running server. Make sure it was started by `npm test` (which sets `ENABLE_TEST_ROUTES=1`), or stop it |
| You want fresh data in the dev app | `npm run db:reset` |
| MCP server `playwright` not listed or not connected | Restart Claude Code in this folder, approve the project server, then check `/mcp`. To re-trigger the approval prompt, run `claude mcp reset-project-choices` |
| MCP says the browser is not installed | Install Google Chrome, ask the assistant to run `browser_install`, or add e.g. `"--browser", "firefox"` to the args in `.mcp.json` |
| `/api/test/reset` returns 404 | The server wasn't started with `ENABLE_TEST_ROUTES=1`. This is intended: the route never exists in normal runs |
