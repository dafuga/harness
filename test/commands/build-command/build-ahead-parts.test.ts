import { describe, expect, test } from 'vitest';
import {
	aheadParts,
	taskWaves
} from '../../../src/commands/development-tooling/build-command/buildTaskWaves';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';

const passed = [{ stage: 'tester', result: 'pass' }];
const part = (name: string, kind: string, uses: string[] = [], stages: object[] = []) =>
	({ name, kind, uses, stages }) as unknown as BuildPart;

describe('the parts that start ahead of their wave', () => {
	const list = part('List', 'section', ['Badge', 'Row']);
	const bar = part('Bar', 'section', ['Row', 'Control']);
	const parts = [
		part('Badge', 'component', [], passed),
		part('Row', 'component', [], passed),
		part('Control', 'component'),
		...[list, bar, part('Page', 'page', ['List', 'Bar'])]
	];

	test('a part whose own parts are all built starts ahead; one that uses an open part waits', () => {
		const waves = taskWaves(parts);
		expect(waves.map((wave) => wave.length)).toEqual([3, 2, 1]);
		expect(aheadParts(parts, waves, 0)).toEqual([list]);
		expect(aheadParts(parts, waves, 1)).toEqual([]);
	});

	test('a wave of shared layout parts lets nothing start ahead of it', () => {
		const all = [part('Sidebar', 'layout'), ...parts];
		const waves = taskWaves(all);
		expect(waves[0].map((one) => one.name)).toEqual(['Sidebar']);
		expect(aheadParts(all, waves, 0)).toEqual([]);
		expect(aheadParts(all, waves, 1)).toEqual([list]);
	});
});
