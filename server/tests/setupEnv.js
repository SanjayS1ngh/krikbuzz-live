import { testDbUrl } from './testDb.js';

// Runs before each test file: point the app at the test database and give it
// a throwaway JWT secret (never the real one).
process.env.DATABASE_URL = testDbUrl();
process.env.JWT_SECRET = 'test-secret-only-for-tests';
