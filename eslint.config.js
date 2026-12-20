import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier';
import harness, { harnessRuleLimits } from './eslint.harness-rules.js';

export default [
	{
		ignores: [
			'dist/**',
			'plugins/**/dist/**',
			'node_modules/**',
			'.cache/**',
			'packages/**',
			'scripts/**'
		]
	},
	{
		files: ['*.js'],
		languageOptions: {
			globals: {
				URL: 'readonly'
			}
		}
	},
	eslint.configs.recommended,
	prettier,
	{
		files: ['src/**/*.ts', 'test/**/*.ts'],
		languageOptions: {
			parser: tsParser,
			parserOptions: {
				project: './tsconfig.json'
			},
			globals: {
				atob: 'readonly',
				btoa: 'readonly',
				Bun: 'readonly',
				console: 'readonly',
				Buffer: 'readonly',
				clearTimeout: 'readonly',
				fetch: 'readonly',
				performance: 'readonly',
				process: 'readonly',
				Request: 'readonly',
				Response: 'readonly',
				setTimeout: 'readonly',
				structuredClone: 'readonly',
				URL: 'readonly'
			}
		},
		plugins: {
			'@typescript-eslint': tseslint,
			harness
		},
		rules: {
			...eslint.configs.recommended.rules,
			'no-unused-vars': 'off',
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'@typescript-eslint/await-thenable': 'error',
			'@typescript-eslint/consistent-type-imports': 'error',
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-floating-promises': 'error',
			'@typescript-eslint/no-misused-promises': 'error',
			'@typescript-eslint/no-unnecessary-type-assertion': 'error',
			'@typescript-eslint/prefer-nullish-coalescing': 'error',
			'@typescript-eslint/prefer-optional-chain': 'error',
			complexity: ['error', harnessRuleLimits.maxComplexity],
			'consistent-return': 'error',
			'harness/architecture-boundaries': 'error',
			'harness/layer-direction': 'error',
			'harness/max-class-lines': 'error',
			'harness/max-method-lines': 'error',
			'harness/no-manager-name': 'error',
			'harness/shared-reuse': 'error',
			'harness/thin-command-modules': 'error',
			'max-classes-per-file': ['error', harnessRuleLimits.maxClassesPerFile],
			'max-depth': ['error', harnessRuleLimits.maxNestingDepth],
			'max-lines': [
				'error',
				{ max: harnessRuleLimits.maxFileLines, skipBlankLines: true, skipComments: true }
			],
			'max-lines-per-function': [
				'error',
				{ max: harnessRuleLimits.maxFunctionLines, skipBlankLines: true, skipComments: true }
			],
			'max-params': ['error', harnessRuleLimits.maxParameters],
			'no-lonely-if': 'error',
			'no-nested-ternary': 'error',
			'no-unused-expressions': 'error'
		}
	},
	{
		// Prettier can expand example fixtures and assertions across many physical lines.
		files: ['test/examples/**/*.test.ts'],
		rules: {
			'max-lines': 'off',
			'max-lines-per-function': 'off'
		}
	},
	{
		files: ['designs/prototype-player/**/*.js'],
		languageOptions: {
			globals: {
				cancelAnimationFrame: 'readonly',
				console: 'readonly',
				document: 'readonly',
				matchMedia: 'readonly',
				performance: 'readonly',
				requestAnimationFrame: 'readonly'
			}
		}
	},
	{
		files: ['docs/spikes/**/*.mjs'],
		languageOptions: {
			globals: {
				Buffer: 'readonly',
				Bun: 'readonly',
				console: 'readonly',
				performance: 'readonly',
				process: 'readonly'
			}
		}
	}
];
