import { describe, expect, test, vi } from 'vitest';
import { changeCheckEntry } from '../../../src/commands/development-tooling/build-command/buildChangeCheck';
import { turnsLeft } from '../../../src/commands/development-tooling/build-command/buildRetry';
import { built } from '../../../src/commands/development-tooling/build-command/buildTaskWaves';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { partTesterEntry } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import { adoptKeptPart } from '../../../src/commands/development-tooling/build-command/buildAdopt';
import { adopt, judge, kept, rig } from './buildAdoptFixture';

describe('adopting a kept candidate', () => {
	test('a candidate that passes the declared check is recorded as passed and landed, with no coder turn', async () => {
		const made = rig('pass');
		const result = await adopt(made);
		expect(result).toMatchObject({ part: 'Pill', result: 'pass', checkpoint: kept });
		expect(result.landed).toBe('landed1');
		const last = made.pill.stages.at(-1)!;
		expect(last).toMatchObject({ stage: 'tester', result: 'pass', actor: 'harness build adopt' });
		expect(last.detail).toContain(kept.slice(0, 10));
		expect(last.costUsd).toBe(0.01);
		expect(made.run.receipt.costUsd).toBeCloseTo(0.05);
		expect(made.pill.landed).toBe('landed1');
		expect(built(made.pill)).toBe(true);
		expect(made.calls[0]).toBe(`restore ${kept} ${made.pill.target} ${made.pill.test}`);
		expect(made.ports.land).toHaveBeenCalledWith([
			{ component: 'Pill', checkpoint: kept, files: [made.pill.target, made.pill.test] }
		]);
		expect(made.save).toHaveBeenCalled();
		for (const call of Object.values(made.coders)) expect(call).not.toHaveBeenCalled();
		// Its ladder stays spent: adoption is no further step.
		expect(turnsLeft(made.pill)).toBe(0);
	});

	test('the companion files a shared part keeps its page variants in are checked and landed with it', async () => {
		const asked: string[] = [];
		const made = rig('pass', {
			companions: async (commit, target) => {
				asked.push(`${commit} ${target}`);
				return ['src/Pill.examples.ts', 'src/Pill.HubPlansPage.svelte'];
			}
		});
		await adopt(made);
		expect(asked).toEqual([`${kept} ${made.pill.target}`]);
		const files = [
			made.pill.target,
			made.pill.test,
			'src/Pill.examples.ts',
			'src/Pill.HubPlansPage.svelte'
		];
		expect(made.calls[0]).toBe(`restore ${kept} ${files.join(' ')}`);
		expect(made.ports.land).toHaveBeenCalledWith([{ component: 'Pill', checkpoint: kept, files }]);
	});

	test('a failing candidate puts its companion files back as HEAD has them', async () => {
		const made = rig('fail', { companions: async () => ['src/Pill.examples.ts'] });
		await adopt(made);
		expect(made.calls.at(-1)).toBe(
			`restore HEAD ${made.pill.target} ${made.pill.test} src/Pill.examples.ts`
		);
		expect(made.ports.land).not.toHaveBeenCalled();
	});
});

describe('the check of an adoption', () => {
	test('the check is the task check: the shared tester on the fresh judge, with the eye reviewer', async () => {
		const made = rig('pass');
		await adopt(made);
		const [argv, timeoutMs] = vi.mocked(made.effects.check).mock.calls[0];
		expect(argv.slice(0, 3)).toEqual(['bun', 'run', partTesterEntry]);
		expect(argv).toEqual(expect.arrayContaining(['--part', 'Pill', '--hash', judge.hash]));
		expect(argv).toEqual(expect.arrayContaining(['--test', made.pill.test]));
		expect(argv[argv.indexOf('--eye-model') + 1]).toBe('claude-haiku-5-5:max');
		expect(timeoutMs).toBe(300_000);
		// The judge is fixed here and now, for the adopted part alone.
		expect(made.ports.judge).toHaveBeenCalledWith(
			made.run.plan,
			expect.objectContaining({ parts: ['Pill'] })
		);
	});
});

describe('what the check of an adoption reads and names', () => {
	test('a verdict an earlier run left is dropped before the check, so only its own is read', async () => {
		const made = rig('pass');
		await adopt(made);
		expect(made.calls.slice(0, 3)).toEqual([
			expect.stringMatching(/^restore c/),
			'forget',
			'check'
		]);
		expect(made.ports.forget).toHaveBeenCalledWith(judge, made.pill);
	});

	test('a child the design does not draw here is not asked of the check, built or not', async () => {
		const made = rig('pass');
		const parts = made.run.receipt.taskBuild!.parts;
		const listRow = parts.find((part) => part.name === 'List row')!;
		Object.assign(listRow, { checkpoint: kept, stages: [...made.pill.stages] });
		const fixed = { parts: [{ part: 'List row', unshown: ['Pill'] }] };
		vi.mocked(made.ports.source).mockResolvedValue(JSON.stringify(fixed));
		const result = await adoptKeptPart(made.run, { part: 'List row' });
		expect(result.result).toBe('pass');
		expect(made.ports.source).toHaveBeenCalledWith(judge.rows);
		const [argv] = vi.mocked(made.effects.check).mock.calls[0];
		expect(argv).not.toContain('--uses');
	});

	test('the reviewer stays on Haiku max and refuses non-Haiku models', async () => {
		const made = rig('pass');
		await adopt(made, { eyeModel: 'haiku' });
		const [argv] = vi.mocked(made.effects.check).mock.calls[0];
		expect(argv[argv.indexOf('--eye-model') + 1]).toBe('claude-haiku-5-5:max');
		await expect(adopt(rig('pass'), { eyeModel: 'opus' })).rejects.toThrow(/claude-haiku-5-5:max/);
	});

	test('an edited part is checked by the change check, then the tester', async () => {
		const made = rig('pass');
		Object.assign(made.pill, {
			action: 'edit',
			tests: { existing: ['pill.test.ts'], users: [], added: [made.pill.test] }
		} satisfies Partial<BuildPart>);
		await adopt(made);
		const [argv, timeoutMs] = vi.mocked(made.effects.check).mock.calls[0];
		expect(argv.slice(0, 3)).toEqual(['bun', 'run', changeCheckEntry]);
		expect(argv).toContain('--then');
		expect(timeoutMs).toBe(600_000);
	});
});

describe('a kept candidate that does not pass', () => {
	test('a candidate that still fails is recorded as failed, and the tree is put back', async () => {
		const made = rig('fail');
		const result = await adopt(made);
		expect(result).toMatchObject({ part: 'Pill', result: 'fail' });
		expect(result.landed).toBeUndefined();
		const last = made.pill.stages.at(-1)!;
		expect(last).toMatchObject({ stage: 'tester', result: 'fail', cause: 'contract' });
		expect(last.detail).toContain('The heading is heavier.');
		expect(made.calls.at(-1)).toBe(`restore HEAD ${made.pill.target} ${made.pill.test}`);
		expect(made.ports.land).not.toHaveBeenCalled();
		expect(built(made.pill)).toBe(false);
		expect(made.save).toHaveBeenCalled();
		for (const call of Object.values(made.coders)) expect(call).not.toHaveBeenCalled();
	});

	test('a check that left no report fails the candidate and puts the tree back', async () => {
		const made = rig('pass', { report: async () => undefined });
		const result = await adopt(made);
		expect(result.result).toBe('fail');
		expect(made.calls.at(-1)).toMatch(/^restore HEAD /);
		expect(made.ports.land).not.toHaveBeenCalled();
	});

	test('a check that throws puts the tree back before the error leaves', async () => {
		const made = rig('pass', { check: async () => Promise.reject(new Error('no browser')) });
		await expect(adopt(made)).rejects.toThrow('no browser');
		expect(made.calls.at(-1)).toMatch(/^restore HEAD /);
		expect(made.pill.stages).toHaveLength(7);
	});
});
