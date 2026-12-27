import globals from 'globals'

const shared = {
  'no-undef': 'error',
  'no-unused-vars': [
    'error',
    {
      args: 'after-used',
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrors: 'none',
      ignoreRestSiblings: true
    }
  ],
  'no-unreachable': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-dupe-class-members': 'error',
  'no-duplicate-imports': 'error',
  'no-constant-binary-expression': 'error',
  'no-fallthrough': 'error',
  'no-async-promise-executor': 'error',
  'no-self-assign': 'error',
  'no-loss-of-precision': 'error'
}

export default [
  { ignores: ['dist/**', 'node_modules/**', 'vendor/**', 'artifacts/**', '**/.scratch/**'] },
  {
    files: ['apps/**/*.mjs', 'packages/**/*.mjs'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
    rules: shared
  },
  {
    files: ['tests/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, kitten: 'readonly', meadow: 'readonly' }
    },
    rules: shared
  }
]
