import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const prismaPatterns = [
  {
    group: ['@prisma/*', '**/generated/client', '**/generated/client/*', '@noticelens/db/src/*'],
    message: 'Use the clients exported by @noticelens/db. Tenant tables are only reachable through withWorkspace.',
  },
];

const providerSdkPatterns = [
  {
    group: ['@google/genai', '@google/genai/*', 'groq-sdk', 'groq-sdk/*'],
    message: 'Model calls go through @noticelens/llm. Provider SDKs are only allowed inside packages/llm.',
  },
];

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/.next/**', '**/.turbo/**', '**/coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': 'allow-with-description', minimumDescriptionLength: 10 },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'error',
    },
  },
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [...prismaPatterns, ...providerSdkPatterns],
        },
      ],
    },
  },
  {
    files: ['packages/llm/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: prismaPatterns }],
    },
  },
  {
    files: ['packages/db/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  prettier,
);
