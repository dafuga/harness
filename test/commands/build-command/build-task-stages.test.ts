import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

async function run(receipt: LiveReceipt, fake: ReturnType<typeof fakePorts>) {
	const saved: string[] = [];
	const result = await runTaskBuild(receipt, buildPlanFixture(), fake.ports, async (next) => {
		saved.push(next.status);
	});
	const stages = result.taskBuild!.stages.map((row) => `${row.stage} ${row.result} ${row.actor}`);
	return { result, saved, stages };
}

describe('task build stages', () => {
	test('contracts, code and tester pass through the task queue', async () => {
		const fake = fakePorts();
		const { result, saved, stages } = await run(receiptFixture(), fake);
		expect(fake.calls).toEqual([
			'register packages/hub/src/routes/lists/+page.svelte',
			'feature build-zv81my49pj',
			'add build-zv81my49pj-hub-lists-page',
			'work build-zv81my49pj hub.page.lists packages/hub/test/routes/hub-lists-page.test.ts'
		]);
		expect(stages).toEqual([
			'contracts pass harness task add',
			'code pass claude-opus-5-5',
			'tester pass harness task check'
		]);
		expect(result).toMatchObject({ status: 'built', costUsd: 2.5 });
		expect(result.taskBuild).toMatchObject({
			module: 'hub.page.lists',
			registered: 'c0ffee',
			checkpoint: 'beef'
		});
		expect(result.taskBuild!.stages.every((row) => row.minutes > 0)).toBe(true);
		expect(saved.at(-1)).toBe('built');
	});

	test('a refused task stops before any model is called', async () => {
		const fake = fakePorts({}, { add: 'Module hub.page.lists is not active at HEAD.' });
		const { result, stages } = await run(receiptFixture(), fake);
		expect(fake.calls.some((call) => call.startsWith('work'))).toBe(false);
		expect(stages).toEqual(['contracts fail harness task add']);
		expect(result.status).toBe('build-blocked');
		expect(result.taskBuild!.stages[0].detail).toContain('not active at HEAD');
	});

	test('a failed worker turn records its cost and skips the tester', async () => {
		const fake = fakePorts({
			status: 'failed',
			error: 'model refused',
			costUsd: 0.4,
			checkPassed: false
		});
		const { result, stages } = await run(receiptFixture(), fake);
		expect(stages).toEqual(['contracts pass harness task add', 'code fail claude-opus-5-5']);
		expect(result).toMatchObject({ status: 'build-blocked', costUsd: 0.4 });
		expect(result.taskBuild!.stages[1].detail).toBe('worker failed: model refused');
	});

	test('a failing page test blocks the build after the code is written', async () => {
		const fake = fakePorts({ checkPassed: false });
		const { result, stages } = await run(receiptFixture(), fake);
		expect(stages.at(-1)).toBe('tester fail harness task check');
		expect(result.status).toBe('build-blocked');
	});
});

describe('task build continue', () => {
	test('continue resumes after the stages that already passed', async () => {
		const receipt = receiptFixture();
		await run(receipt, fakePorts({ checkPassed: false }));
		const again = fakePorts();
		const { result, stages } = await run(receipt, again);
		expect(again.calls).toEqual([
			'work build-zv81my49pj hub.page.lists packages/hub/test/routes/hub-lists-page.test.ts'
		]);
		expect(stages.slice(3)).toEqual([
			'code pass claude-opus-5-5',
			'tester pass harness task check'
		]);
		expect(result).toMatchObject({ status: 'built', costUsd: 5 });
	});
});
