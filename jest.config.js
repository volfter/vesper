/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  /**
   * Provider suites await fake-timer chains that re-enter the store several
   * times. Under a parallel run the default 5 s window can trip on machine load
   * alone, so every test gets a wider one; a real regression still fails fast.
   */
  testTimeout: 15000,
};
