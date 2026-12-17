import type { Config } from 'jest';

const sharedModuleNameMapper = {
  '^@tax/domain$': '<rootDir>/packages/domain/src/index.ts',
  '^@tax/contracts$': '<rootDir>/packages/contracts/src/index.ts',
  '^@/(.*)$': ['<rootDir>/apps/web/src/$1', '<rootDir>/src/$1'],
  '\\.css$': '<rootDir>/jest.cssMock.cjs',
};

const sharedTransform = {
  '^.+\\.tsx?$': [
    'ts-jest',
    {
      useESM: false,
      tsconfig: {
        esModuleInterop: true,
        allowJs: true,
        resolveJsonModule: true,
        strict: true,
        noImplicitAny: true,
        jsx: 'react-jsx',
        types: ['jest', 'node', 'testing-library__jest-dom', 'vite/client'],
        paths: {
          '@tax/domain': ['./packages/domain/src/index.ts'],
          '@tax/contracts': ['./packages/contracts/src/index.ts'],
          '@/*': ['./apps/web/src/*', './src/*'],
        },
      },
    },
  ] as [string, Record<string, unknown>],
};

const config: Config = {
  projects: [
    {
      displayName: 'domain',
      preset: 'ts-jest',
      testEnvironment: 'node',
      moduleNameMapper: sharedModuleNameMapper,
      transform: sharedTransform,
      testMatch: ['<rootDir>/packages/domain/**/*.spec.ts'],
    },
    {
      displayName: 'contracts',
      preset: 'ts-jest',
      testEnvironment: 'node',
      moduleNameMapper: sharedModuleNameMapper,
      transform: sharedTransform,
      testMatch: ['<rootDir>/packages/contracts/**/*.spec.ts'],
    },
    {
      displayName: 'gas-backend',
      preset: 'ts-jest',
      testEnvironment: 'node',
      moduleNameMapper: sharedModuleNameMapper,
      transform: sharedTransform,
      testMatch: ['<rootDir>/apps/gas-backend/**/*.spec.ts'],
    },
    {
      displayName: 'web',
      preset: 'ts-jest',
      testEnvironment: 'jsdom',
      setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
      moduleNameMapper: sharedModuleNameMapper,
      transform: sharedTransform,
      testMatch: [
        '<rootDir>/src/**/*.spec.ts',
        '<rootDir>/src/**/*.spec.tsx',
        '<rootDir>/apps/web/**/*.spec.ts',
        '<rootDir>/apps/web/**/*.spec.tsx',
        '<rootDir>/scripts/**/*.spec.ts',
      ],
    },
  ],
  collectCoverageFrom: [
    'packages/domain/src/**/*.ts',
    'packages/contracts/src/**/*.ts',
    'apps/gas-backend/src/**/*.ts',
    'apps/web/src/**/*.{ts,tsx}',
    'src/**/*.{ts,tsx}',
    '!**/*.spec.{ts,tsx}',
    '!**/*.d.ts',
    '!**/test-helpers/**',
    '!**/test-utils/**',
    '!src/main.tsx',
    '!src/App.tsx',
  ],
  coverageThreshold: {
    global: {
      lines: 80,
      statements: 80,
      functions: 80,
      branches: 70,
    },
    './packages/domain/src/': {
      lines: 95,
      statements: 95,
      functions: 95,
    },
    './apps/gas-backend/src/': {
      lines: 95,
      statements: 95,
      functions: 95,
    },
  },
};

export default config;
