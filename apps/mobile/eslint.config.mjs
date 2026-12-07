import expoConfig from 'eslint-config-expo/flat.js';
import boundaries from 'eslint-plugin-boundaries';

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      '.expo-verify-dist/**',
      'dist/**',
      'android/**',
      'ios/**',
    ],
  },
  ...expoConfig,
  {
    files: ['app/**/*.{ts,tsx,js,jsx}', 'src/**/*.{ts,tsx,js,jsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'firebase',
              message:
                'ADR-0002 forbids the Firebase JS SDK (`firebase`) in mobile app code. Use `@react-native-firebase/*` inside `src/core/` or `modules/*/repositories/` only.',
            },
          ],
          patterns: [
            {
              regex: '^firebase/',
              message:
                'ADR-0002 forbids the Firebase JS SDK (`firebase/*`) in mobile app code. Use `@react-native-firebase/*` inside `src/core/` or `modules/*/repositories/` only.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'app/**/*.{ts,tsx}',
      'src/components/**/*.{ts,tsx}',
      'src/modules/*/ui/**/*.{ts,tsx}',
      'src/modules/*/hooks/**/*.{ts,tsx}',
      'src/modules/*/domain/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'firebase',
              message:
                'ADR-0002 forbids the Firebase JS SDK (`firebase`) in mobile app code. Use `@react-native-firebase/*` inside `src/core/` or `modules/*/repositories/` only.',
            },
            {
              name: 'axios',
              message:
                'Layer boundary violation: routes, components, module UI, hooks, and domain must not import `@react-native-firebase/*` or `axios`. Go through repository interfaces.',
            },
            {
              name: 'expo-notifications',
              message:
                'Layer boundary violation: routes, components, module UI, hooks, and domain must not import `expo-notifications` directly. Go through `@/core/notifications`.',
            },
            {
              name: 'expo-local-authentication',
              message:
                'Layer boundary violation: routes, components, module UI, hooks, and domain must not import `expo-local-authentication` directly. Go through `@/core/security`.',
            },
          ],
          patterns: [
            {
              regex: '^firebase/',
              message:
                'ADR-0002 forbids the Firebase JS SDK (`firebase/*`) in mobile app code. Use `@react-native-firebase/*` inside `src/core/` or `modules/*/repositories/` only.',
            },
            {
              regex: '^(@react-native-firebase/|axios/)',
              message:
                'Layer boundary violation: routes, components, module UI, hooks, and domain must not import `@react-native-firebase/*` or `axios`. Go through repository interfaces.',
            },
            {
              regex: 'modules/sms-reader',
              message:
                'Layer boundary violation: routes, components, module UI, hooks, and domain must not import `modules/sms-reader` directly. Go through `@/core/sms`.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    plugins: {
      boundaries,
    },
    settings: {
      'boundaries/include': ['app/**/*', 'src/**/*'],
      'boundaries/elements': [
        {
          type: 'routes',
          pattern: 'app/**/*',
          mode: 'full',
        },
        {
          type: 'components',
          pattern: 'src/components/**/*',
          mode: 'full',
        },
        {
          type: 'core-di',
          pattern: 'src/core/di/**/*',
          mode: 'full',
        },
        {
          type: 'core',
          pattern: 'src/core/**/*',
          mode: 'full',
        },
        {
          type: 'module-api',
          pattern: 'src/modules/*/index.ts',
          capture: ['module'],
          mode: 'full',
        },
        {
          type: 'module-ui',
          pattern: 'src/modules/*/ui/**/*',
          capture: ['module'],
          mode: 'full',
        },
        {
          type: 'module-hooks',
          pattern: 'src/modules/*/hooks/**/*',
          capture: ['module'],
          mode: 'full',
        },
        {
          type: 'module-repositories',
          pattern: 'src/modules/*/repositories/**/*',
          capture: ['module'],
          mode: 'full',
        },
        {
          type: 'module-domain',
          pattern: 'src/modules/*/domain/**/*',
          capture: ['module'],
          mode: 'full',
        },
      ],
    },
    rules: {
      'boundaries/element-types': [
        'error',
        {
          default: 'disallow',
          rules: [
            {
              from: 'routes',
              allow: ['routes', 'components', 'core', 'core-di', 'module-api', 'module-ui'],
            },
            {
              from: 'components',
              allow: ['components', 'core'],
            },
            {
              from: 'core',
              allow: ['core'],
            },
            {
              from: 'core-di',
              allow: ['core', 'core-di', 'module-api', 'module-repositories', 'module-domain'],
            },
            {
              from: 'module-api',
              allow: [
                'components',
                'core',
                'core-di',
                ['module-ui', { module: '${from.module}' }],
                ['module-hooks', { module: '${from.module}' }],
                ['module-repositories', { module: '${from.module}' }],
                ['module-domain', { module: '${from.module}' }],
              ],
            },
            {
              from: 'module-ui',
              allow: [
                'components',
                'core',
                'module-api',
                ['module-ui', { module: '${from.module}' }],
                ['module-hooks', { module: '${from.module}' }],
                ['module-domain', { module: '${from.module}' }],
              ],
            },
            {
              from: 'module-hooks',
              allow: [
                'core',
                'core-di',
                'module-api',
                ['module-hooks', { module: '${from.module}' }],
                ['module-repositories', { module: '${from.module}' }],
                ['module-domain', { module: '${from.module}' }],
              ],
            },
            {
              from: 'module-repositories',
              allow: [
                'core',
                ['module-repositories', { module: '${from.module}' }],
                ['module-domain', { module: '${from.module}' }],
              ],
            },
            {
              from: 'module-domain',
              allow: ['core', ['module-domain', { module: '${from.module}' }]],
            },
          ],
        },
      ],
    },
  },
];
