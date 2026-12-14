import { describe, expect, test } from 'vitest';
import { parseWaveFiles } from '../src/commands/development-tooling/factory-command/factoryRunUiWaveCommit';

const COMP_SVELTE = 'packages/reports/src/built/components/ActionButton.svelte';
const COMP_TYPES = 'packages/reports/src/built/components/ActionButton.types.ts';

describe('companion <Name>.types.ts support in UI wave commit', () => {
	test('accepts <Name>.svelte together with sibling <Name>.types.ts in the same folder', () => {
		const files = parseWaveFiles(
			JSON.stringify({
				files: [
					{ path: COMP_TYPES, content: 'export interface ActionButtonProps { label: string; }\n' },
					{ path: COMP_SVELTE, content: '<script lang="ts">import type { ActionButtonProps } from "./ActionButton.types";</script><button></button>\n' }
				]
			})
		);
		expect(files.map((f) => f.path)).toEqual([COMP_TYPES, COMP_SVELTE]);
	});

	test('refuses foreign .ts files, orphan .types.ts, and paths outside src/', () => {
		// Foreign non-.types.ts helper
		expect(() =>
			parseWaveFiles(
				JSON.stringify({
					files: [
						{ path: COMP_SVELTE, content: '<button></button>' },
						{ path: 'packages/reports/src/built/components/ActionButton.ts', content: 'export const x = 1;' }
					]
				})
			)
		).toThrow(/Invalid generated file path for wave commit/);

		// Orphan .types.ts without matching <Name>.svelte in same wave
		expect(() =>
			parseWaveFiles(
				JSON.stringify({
					files: [
						{ path: COMP_SVELTE, content: '<button></button>' },
						{ path: 'packages/reports/src/built/components/OtherPart.types.ts', content: 'export type X = string;' }
					]
				})
			)
		).toThrow(/Invalid generated file path for wave commit/);

		// .types.ts in a different folder than <Name>.svelte
		expect(() =>
			parseWaveFiles(
				JSON.stringify({
					files: [
						{ path: COMP_SVELTE, content: '<button></button>' },
						{ path: 'packages/reports/src/built/other/ActionButton.types.ts', content: 'export type X = string;' }
					]
				})
			)
		).toThrow(/Invalid generated file path for wave commit/);

		// Path outside src/
		expect(() =>
			parseWaveFiles(
				JSON.stringify({
					files: [
						{ path: COMP_SVELTE, content: '<button></button>' },
						{ path: 'scripts/ActionButton.types.ts', content: 'export type X = string;' }
					]
				})
			)
		).toThrow(/Invalid generated file path for wave commit/);
	});
});
