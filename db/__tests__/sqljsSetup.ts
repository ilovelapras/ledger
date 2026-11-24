// Jest setup for `npm run test:sqljs`: load sql.js once, so createTestDb (testDb.ts) builds every test database with it.
import initSqlJs from 'sql.js';

beforeAll(async () => {
  (globalThis as { __SQLJS__?: unknown }).__SQLJS__ ??= await initSqlJs();
});
