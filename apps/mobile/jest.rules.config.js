/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@firebase/app-compat$': require.resolve('@firebase/app-compat'),
  },
  transform: {
    '^.+\\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'] }],
  },
  testMatch: ['<rootDir>/tests/rules/**/*.test.ts'],
  testTimeout: 15000,
};
