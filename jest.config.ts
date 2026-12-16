import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: false,
        tsconfig: {
          esModuleInterop: true,
          allowJs: true,
          resolveJsonModule: true,
          strict: false,
          noImplicitAny: false,
          jsx: 'react-jsx',
          types: ['jest', 'node', 'testing-library__jest-dom'],
        },
      },
    ],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  testMatch: ['**/*.spec.ts', '**/*.spec.tsx'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
  collectCoverageFrom: [
    'src/engine/**/*.ts',
    'src/store/**/*.ts',
    'src/validation/**/*.ts',
    'src/components/**/*.{ts,tsx}',
    'src/utils/**/*.ts',
    'gas-backend/src/**/*.ts',
    '!**/*.spec.{ts,tsx}',
    '!gas-backend/src/**/*.d.ts',
  ],
};

export default config;
