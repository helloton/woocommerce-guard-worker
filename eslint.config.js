import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['coverage/', '.wrangler/'] },
  js.configs.recommended,
  {
    languageOptions: { globals: { ...globals.serviceworker, IdentityTransformStream: 'readonly' } },
    rules: {
      'no-control-regex': 'off', // hidden characters are part of what this Worker looks for
      'object-shorthand': 'error',
      'prefer-const': 'error',
      eqeqeq: 'error',
    },
  },
];
