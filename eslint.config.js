import { builtinModules } from 'node:module';
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';

// ADR 001: the evaluator must stay pure. Lint fails the build if it imports I/O or framework code,
// so the rule does not depend on reviewers noticing.
const evaluatorForbiddenImports = {
  paths: [...builtinModules, 'express', 'mongoose', 'mongodb', 'pino', 'pino-http'].map((name) => ({
    name,
    message: 'server/src/evaluator must stay pure (ADR 001): no framework or I/O imports.',
  })),
  patterns: [
    {
      group: ['node:*', 'express/*', 'mongoose/*', 'mongodb/*'],
      message: 'Evaluator must stay pure (ADR 001).',
    },
    { group: ['../*'], message: 'Evaluator may only import from within its own folder (ADR 001).' },
  ],
};

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'e2e/playwright-report/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
    },
  },
  {
    files: [
      'eslint.config.js',
      'server/**/*.js',
      'client/vite.config.js',
      'e2e/**/*.js',
      'scripts/**/*.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['server/src/**/*.js'],
    rules: { 'no-console': ['error', { allow: ['error', 'warn'] }] },
  },
  {
    files: ['server/src/evaluator/**/*.js'],
    rules: { 'no-restricted-imports': ['error', evaluatorForbiddenImports] },
  },
  {
    files: ['client/**/*.{js,jsx}'],
    ignores: ['client/vite.config.js'],
    ...react.configs.flat.recommended,
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: globals.browser,
    },
    settings: { react: { version: 'detect' } },
  },
  {
    files: ['client/**/*.{js,jsx}'],
    ignores: ['client/vite.config.js'],
    ...react.configs.flat['jsx-runtime'],
  },
  {
    files: ['client/**/*.{js,jsx}'],
    ignores: ['client/vite.config.js'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Plain JavaScript project: prop shapes are documented with JSDoc where it helps.
      'react/prop-types': 'off',
    },
  },
  prettier,
];
