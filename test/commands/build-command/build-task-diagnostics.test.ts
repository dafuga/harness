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

function judged(outcome: object, marks: Record<string, Partial<BuildRows['parts'][number]>> = {}) {
	const plan = buildPlanFixture();
	const parts = everyPart.map((part) => ({ part, rows: [], ...marks[part] }));
	const fixed: BuildRows = { parts, page: [] };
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
		// Each of the three ladder steps failed its check and left the tester's verdict.
		expect(stages.filter((row) => row.stage === 'code')).toMatchObject(
			Array(3).fill({
				result: 'fail',
				detail: 'worker failed: Declared task check failed after 4 rounds.'
			})
		);
		expect(stages.filter((row) => row.stage === 'tester')).toMatchObject(
			['code', 'code', 'contract'].map((cause) => ({
				actor: 'harness part tester',
				result: 'fail',
				cause,
				detail: `judge ${judge.hash}: verdict on Pill`
			}))
		);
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

describe('rows fixed with a look that was not read', () => {
	test('queue no part task: no worker is paid for a plan defect', async () => {
		// Build #1 (HubScheduledDialog, plan run-Gg8bGp): every part's look was unread, every
		// worker was paid, and 12 of 14 parts passed on a note.
		const why =
			'e4 is at 945,22 164x26 in the plan and at 12,18 195x24 in the approved artboard as it renders now';
		const { fake, run } = judged({}, { Pill: { unread: { ids: ['e4'], crop: true, why } } });
		const receipt = await run();
		expect(receipt.status).toBe('build-blocked');
		expect(fake.calls.filter((call) => /^(add|work) /.test(call))).toEqual([]);
		// Pill's look is the unread one; no other part of the plan is started beside it either.
		const first = receipt.taskBuild!.parts.filter((part) => part.stages.length);
		expect(first.length).toBeGreaterThan(1);
		for (const part of first)
			expect(part.stages).toMatchObject([
				{
					...{ stage: 'contracts', result: 'fail', cause: 'contract' },
					detail: `The design's look could not be read for 1 of 5 parts of HubListsPage (Pill): ${why}. These parts cannot be judged against the design, so no part work was started. Re-plan the page (harness plan page HubListsPage) and build again.`
				}
			]);
	});
});

describe('stored rows with an unread look, in a build of selected parts', () => {
	const why =
		't85 is at 1314,645 87x25 in the plan and at 1342,650 49x15 in the approved artboard as it renders now';
	const unread = { unread: { ids: ['t85'], why } };
	const only = (parts: string) => receiptFixture(buildPlanFixture(), { parts });
	const refused = (count: string) =>
		`The design's look could not be read for ${count} parts of HubListsPage (Pill): ${why}.`;

	test('an unread part that is neither selected nor used does not keep a selected part from its task', async () => {
		// First real build (run-jx0Bhw, --parts "Count badge, Schedule button"): the judge was fixed
		// with its notes, then both parts were refused at `harness task add` for the Paused badge.
		const { fake, run } = judged({}, { Header: unread });
		const built = await run(only('Pill'));
		expect(fake.calls.filter((call) => /^(add|work) /.test(call))).toHaveLength(2);
		const stages = built.taskBuild!.parts[0].stages.map((row) => [row.stage, row.result]);
		expect(stages).toEqual([
			['contracts', 'pass'],
			['code', 'pass'],
			['tester', 'pass']
		]);
		expect(built.status).toBe('parts-built');
	});

	test('a selected part that is unread, or uses an unread part, is still refused', async () => {
		const own = judged({}, { Pill: unread });
		const alone = await own.run(only('Pill'));
		expect(alone.taskBuild!.parts[0].stages).toMatchObject([
			{ stage: 'contracts', result: 'fail', detail: expect.stringContaining(refused('1 of 1')) }
		]);
		const user = judged({}, { Pill: unread });
		const both = await user.run(only('Pill, List row'));
		expect(both.taskBuild!.parts[0].stages[0].detail).toContain(refused('1 of 2'));
		expect(user.fake.calls.filter((call) => /^(add|work) /.test(call))).toEqual([]);
	});
});

describe('a build of selected parts', () => {
	test('tells the contract stage its selection, and queues the selected part', async () => {
		// Plan run-jx0Bhw: a defect in the Paused badge stopped a build of the Count badge alone.
		const plan = buildPlanFixture();
		const fake = fakePorts();
		const asked: unknown[] = [];
		fake.ports.judge = async (_plan, scope) => void asked.push(scope);
		await runTaskBuild(receiptFixture(plan, { parts: 'Pill' }), plan, fake.ports, async () => {});
		expect(asked).toEqual([
			{ target: 'packages/hub/src/routes/lists/+page.svelte', parts: ['Pill'] }
		]);
		expect(fake.calls.filter((call) => call.startsWith('add '))).toHaveLength(1);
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
