import ts from 'typescript-eslint';

export default [
  ...ts.configs.recommended,
  {
    files: ['src/**/domain.ts', 'src/**/application.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: ['@nestjs/*', 'drizzle-orm*', 'pg', '**/database/*', '**/http/*', '**/postgres*']
      }]
    }
  }
];
