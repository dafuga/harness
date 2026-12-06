import { describe, expect, test, vi } from 'vitest';
import { adoptKeptPart } from '../../../src/commands/development-tooling/build-command/buildAdopt';
import { adopt, kept, rig, row } from './buildAdoptFixture';

describe('what adoption refuses, before it touches the tree', () => {
	const refused = async (made: ReturnType<typeof rig>, words: RegExp, request = {}) => {
		await expect(adopt(made, request)).rejects.toThrow(words);
		expect(made.calls).toEqual([]);
		expect(made.save).not.toHaveBeenCalled();
		expect(made.pill.stages).toHaveLength(7);
	};

	test('a part the plan does not have', async () => {
		const made = rig();
		await refused(made, /"Pill"/, { part: 'Chip' });
	});

	test('a part that already passed', async () => {
		const made = rig();
		made.pill.stages.push({ ...row, stage: 'tester', result: 'pass', costUsd: 0 });
		await expect(adopt(made)).rejects.toThrow(/already/);
		expect(made.calls).toEqual([]);
	});

	test('a part that kept no candidate', async () => {
		const made = rig();
		delete made.pill.checkpoint;
		await refused(made, /kept no candidate/);
	});

	test('a checkpoint other than the one the receipt kept', async () => {
		await refused(rig(), /receipt/, { checkpoint: 'd'.repeat(40) });
	});

	test('a checkpoint that is not on this computer', async () => {
		await refused(rig('pass', { has: async () => false }), /not on this computer/);
	});

	test('a part that composes a part not built yet', async () => {
		const made = rig();
		const rowPart = made.run.receipt.taskBuild!.parts.find((part) => part.name === 'List row')!;
		rowPart.checkpoint = kept;
		rowPart.stages = [...made.pill.stages];
		await expect(adoptKeptPart(made.run, { part: 'List row' })).rejects.toThrow(/"Pill"/);
		expect(made.calls).toEqual([]);
	});

	test('candidate files with changes of their own in the tree', async () => {
		const made = rig();
		made.effects.changed = async (files) => [files[0]];
		await refused(made, /uncommitted/);
	});

	test('a plan that gives no judge', async () => {
		const made = rig();
		vi.mocked(made.ports.judge).mockResolvedValue(undefined);
		await refused(made, /judge/);
	});

	test('the checkpoint given stands in when it names the kept one by its start', async () => {
		const made = rig('pass');
		const result = await adopt(made, { checkpoint: kept.slice(0, 10) });
		expect(result.result).toBe('pass');
	});
});
