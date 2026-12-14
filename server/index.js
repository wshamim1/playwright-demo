import path from 'node:path';
import { openDb } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const dbPath = path.resolve(process.env.DB_PATH || 'data/shop.db');

const db = openDb(dbPath);
const app = createApp(db, { enableTestRoutes: process.env.ENABLE_TEST_ROUTES === '1' });

app.listen(port, () => {
  console.log(`Orders dashboard running at http://localhost:${port}  (db: ${dbPath})`);
});
