import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'dev-dist'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Regla del proyecto: las pantallas no llaman a Supabase directamente.
      // Todo pasa por src/lib/datos/ (ver docs/05-hoja-de-ruta.md, Módulo 0).
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*', '**/lib/supabase', '**/lib/supabase.ts'],
              message: 'Usa la capa de datos (src/lib/datos/) en lugar de llamar a Supabase directamente.',
            },
          ],
        },
      ],
    },
  },
  {
    // La capa de datos y el cliente son los únicos lugares que pueden usar Supabase.
    files: ['src/lib/datos/**/*.ts', 'src/lib/supabase.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['scripts/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
)
