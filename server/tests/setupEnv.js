import { testDbUrl } from './testDb.js';

// Runs before each test file: point the app at this worker's test database and
// give it a throwaway JWT secret (never the real one).
process.env.DATABASE_URL = testDbUrl(process.env.VITEST_POOL_ID);
process.env.JWT_SECRET = 'test-secret-only-for-tests';
