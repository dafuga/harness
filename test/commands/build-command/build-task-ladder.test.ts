import { describe, expect, test } from 'vitest';
import { stepsLeft } from '../../../src/commands/development-tooling/build-command/buildPartSteps';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

async function run(receipt: LiveReceipt, fake: ReturnType<typeof fakePorts>) {
	const save = async () => undefined;
	return { result: await runTaskBuild(receipt, buildPlanFixture(), fake.ports, save) };
}

/** ListRow's worker commits, but the shared tester fails it, on the first turn and on its repair. */
const listRowFails = (module: string) =>
	module === 'hub.ListRow' ? { checkPassed: false, turns: 2 } : { turns: 1 };
const rowsOf = (part: BuildPart, stage: 'code' | 'tester') =>
	part.stages.filter((row) => row.stage === stage);
const listRow = (receipt: LiveReceipt) =>
	receipt.taskBuild!.parts.find((part) => part.component === 'ListRow')!;
const turnsOf = (fake: ReturnType<typeof fakePorts>, module: string) =>
	fake.turns.filter(([name]) => name === module).map(([, allowed]) => allowed);

describe('the part retry ladder runs in the part build', () => {
	test('a failing part climbs three Haiku write steps, each a first turn and one repair', async () => {
		const receipt = receiptFixture();
		const fake = fakePorts(listRowFails);
		await run(receipt, fake);
		expect(turnsOf(fake, 'hub.ListRow')).toEqual([2, 2, 2]);
		const part = listRow(receipt);
		expect(rowsOf(part, 'code').map((row) => row.step)).toEqual([
			'haiku-write-1',
			'haiku-write-2',
			'haiku-write-3'
		]);
		expect(rowsOf(part, 'code').every((row) => row.way === 'write' && row.computer)).toBe(true);
		expect(rowsOf(part, 'tester').map((row) => row.cause)).toEqual(['code', 'code', 'contract']);
		expect(
			fake.calls.filter((call) => call.endsWith('-list-row') && call.startsWith('retry'))
		).toHaveLength(2);
		expect(part).toMatchObject({ way: 'write', step: 'haiku-write-3' });
	});

	test('a part that passes on its second step stops climbing', async () => {
		const receipt = receiptFixture();
		const fake = fakePorts((module, call) =>
			module === 'hub.Pill' && call === 1 ? { checkPassed: false, turns: 2 } : { turns: 1 }
		);
		await run(receipt, fake);
		expect(turnsOf(fake, 'hub.Pill')).toEqual([2, 2]);
		const pill = receipt.taskBuild!.parts.find((part) => part.component === 'Pill')!;
		expect(rowsOf(pill, 'code').map((row) => row.step)).toEqual(['haiku-write-1', 'haiku-write-2']);
		expect(rowsOf(pill, 'tester').map((row) => row.result)).toEqual(['fail', 'pass']);
	});

	test('a lost network spends no step: the same step runs again', async () => {
		const receipt = receiptFixture();
		const fake = fakePorts((module, call) =>
			module === 'hub.Pill' && call === 1
				? { status: 'failed', error: 'fetch failed', checkPassed: false, turns: 0, costUsd: 0 }
				: { turns: 1 }
		);
		await run(receipt, fake);
		const pill = receipt.taskBuild!.parts.find((part) => part.component === 'Pill')!;
		expect(rowsOf(pill, 'code').map((row) => [row.step, row.cause])).toEqual([
			['haiku-write-1', 'infra'],
			['haiku-write-1', undefined]
		]);
		expect(stepsLeft(pill)).toBe(2);
	});
});

describe('0-turn transient worker stops retry without spending a step', () => {
	test('a 0-turn worker idle retries the same step without stopping at write-1', async () => {
		const receipt = receiptFixture();
		const fake = fakePorts((module, call) =>
			module === 'hub.Pill' && call <= 2
				? { status: 'idle', checkPassed: false, turns: 0, costUsd: 0 }
				: { turns: 1 }
		);
		const { result } = await run(receipt, fake);
		const pill = receipt.taskBuild!.parts.find((part) => part.component === 'Pill')!;
		expect(result.status).toBe('built');
		expect(pill.sorted).toBeUndefined();
		expect(rowsOf(pill, 'code').map((row) => [row.step, row.cause])).toEqual([
			['haiku-write-1', 'infra'],
			['haiku-write-1', 'infra'],
			['haiku-write-1', undefined]
		]);
		expect(stepsLeft(pill)).toBe(2);
	});

	test('a 0-turn stalled worker retries at the same step while auth errors still stop', async () => {
		const receipt = receiptFixture();
		const fake = fakePorts((module, call) => {
			if (module === 'hub.Pill' && call === 1)
				return {
					status: 'failed',
					error: 'worker stalled before output',
					checkPassed: false,
					turns: 0,
					costUsd: 0
				};
			if (module === 'hub.ListRow')
				return {
					status: 'failed',
					error: 'Invalid API key · Please run /login',
					checkPassed: false,
					turns: 0,
					costUsd: 0
				};
			return { turns: 1 };
		});
		await run(receipt, fake);
		const pill = receipt.taskBuild!.parts.find((part) => part.component === 'Pill')!;
		expect(rowsOf(pill, 'code').map((row) => [row.step, row.cause])).toEqual([
			['haiku-write-1', 'infra'],
			['haiku-write-1', undefined]
		]);
		const row = listRow(receipt);
		expect(rowsOf(row, 'code').map((entry) => [entry.step, entry.cause])).toEqual([
			['haiku-write-1', 'auth']
		]);
	});
});

describe('the part retry ladder across continues', () => {
	test('continue never gives a part more steps than the ladder holds', async () => {
		const receipt = receiptFixture();
		await run(receipt, fakePorts(listRowFails));
		const again = fakePorts();
		const { result } = await run(receipt, again);
		expect(again.calls.filter((call) => call.startsWith('work')).join()).not.toContain('ListRow');
		expect(result.status).toBe('build-blocked');
		expect(again.notes.join('\n')).toContain('ListRow | none | retry spent');
		expect(stepsLeft(listRow(receipt))).toBe(0);
	});

	test('continue starts a part after the steps it already spent', () => {
		const part = {
			stages: [
				{ stage: 'code', result: 'fail', step: 'haiku-write-1', turns: 2, costUsd: 0.4 },
				{ stage: 'tester', result: 'fail', step: 'haiku-write-1', turns: undefined, costUsd: 0 }
			]
		} as unknown as BuildPart;
		expect(stepsLeft(part)).toBe(2);
	});

	test('the ladder holds no Sonnet step', () => {
		const receipt = receiptFixture();
		const part = receipt.taskBuild!.parts[0];
		part.step = 'sonnet-write-1' as never;
		expect(taskBuildSchema.safeParse(receipt.taskBuild).success).toBe(false);
	});
});
