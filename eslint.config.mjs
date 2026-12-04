import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import unusedImports from 'eslint-plugin-unused-imports';

const useAppSelect = {
  selector: 'JSXOpeningElement[name.type="JSXIdentifier"][name.name="select"]',
  message: 'Use AppSelect for native choice controls.',
};

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.pnpm-store/**',
      'apps/web/src/generated/**',
      'infra/prisma/prisma/migrations/**',
    ],
  },
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'unused-imports': unusedImports,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'unused-imports/no-unused-imports': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['apps/web/src/components/AppSelect.tsx'],
    rules: { 'no-restricted-syntax': ['error', useAppSelect] },
  },
  {
    files: ['apps/web/src/{features,pages}/dataset/**/*.tsx'],
    ignores: ['apps/web/src/features/dataset/DatasetTable.tsx'],
    rules: {
      'no-restricted-syntax': ['error', useAppSelect, {
        selector: 'JSXOpeningElement[name.type="JSXIdentifier"][name.name="table"]',
        message: 'Use DatasetTable for dataset lists and reviews. Declare columns with DatasetTableContent or supply custom table sections.',
      }],
    },
  },
];
