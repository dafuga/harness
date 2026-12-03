import { describe, expect, test } from 'vitest';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuildJudge } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const judge: BuildJudge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'ab12'.repeat(16),
	out: '/builds/part-tester/HubListsPage/run-test'
};
const everyPart = [...buildPlanFixture().main, ...buildPlanFixture().shared].map(
	(part) => part.name
);

function judged(outcome: object) {
	const plan = buildPlanFixture();
	const fixed: BuildRows = { parts: everyPart.map((part) => ({ part, rows: [] })), page: [] };
	const fake = fakePorts(outcome);
	const landed = fake.ports.source;
	fake.ports.judge = async () => judge;
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : landed(path));
	fake.ports.verdict = async (_judge, part) => `verdict on ${part.component}`;
	const run = (receipt = receiptFixture()) =>
		runTaskBuild(receipt, plan, fake.ports, async () => undefined);
	return { fake, run };
}

describe('build failure diagnostics', () => {
	test('a worker that fails after check rounds keeps the shared tester last verdict in the receipt', async () => {
		const { run } = judged({
			status: 'failed',
			error: 'Declared task check failed after 4 rounds.',
			checkPassed: false
		});
		const receipt = await run();
		const stages = receipt.taskBuild!.parts[0].stages;
		expect(stages.filter((row) => row.stage === 'code')).toMatchObject([
			{ result: 'fail', detail: 'worker failed: Declared task check failed after 4 rounds.' }
		]);
		expect(stages.filter((row) => row.stage === 'tester')).toMatchObject([
			{
				actor: 'harness part tester',
				result: 'fail',
				cause: 'code',
				detail: `judge ${judge.hash}: verdict on Pill`
			}
		]);
	});

	test('a zero-cost login error records cause auth and stops starting more parts in the wave', async () => {
		const { fake, run } = judged({
			status: 'failed',
			error: 'Invalid API key · Please run /login',
			costUsd: 0,
			checkPassed: false
		});
		const receipt = await run(receiptFixture(buildPlanFixture(), { concurrency: 1 }));
		expect(receipt.status).toBe('build-blocked');
		expect(fake.calls.filter((call) => call.startsWith('work'))).toHaveLength(1);
		expect(receipt.taskBuild!.parts[0].stages.at(-1)).toMatchObject({
			stage: 'code',
			result: 'fail',
			cause: 'auth',
			costUsd: 0
		});
	});
});

describe('wave runner infra retries', () => {
	test('infra failures retry without spending either of the two part tries and record queuedMinutes', async () => {
		let calls = 0;
		const plan = buildPlanFixture();
		const fake = fakePorts(() => {
			calls++;
			if (calls === 1)
				return {
					status: 'failed',
					error: 'SQLITE_BUSY: database is locked',
					costUsd: 0,
					checkPassed: false,
					queuedMinutes: 0.4
				};
			if (calls === 2) return { checkPassed: false, queuedMinutes: 0.1 };
			return { checkPassed: true, queuedMinutes: 0.2 };
		});
		const receipt = await runTaskBuild(
			receiptFixture(plan, { parts: 'Pill' }),
			plan,
			fake.ports,
			async () => undefined
		);
		expect(receipt.status).toBe('parts-built');
		expect(calls).toBe(3);
		const codes = receipt.taskBuild!.parts[0].stages.filter((row) => row.stage === 'code');
		expect(codes.map((row) => [row.result, row.cause, row.queuedMinutes])).toEqual([
			['fail', 'infra', 0.4],
			['pass', undefined, 0.1],
			['pass', undefined, 0.2]
		]);
	});
});
