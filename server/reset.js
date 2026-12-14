import path from 'node:path';
import { openDb, resetDb } from './db.js';

const dbPath = path.resolve(process.env.DB_PATH || 'data/shop.db');
resetDb(openDb(dbPath));
console.log(`Database reset with seed data: ${dbPath}`);
