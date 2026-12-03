import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

async function run(receipt: LiveReceipt, fake: ReturnType<typeof fakePorts>) {
	const saved: string[] = [];
	const result = await runTaskBuild(receipt, buildPlanFixture(), fake.ports, async (next) => {
		saved.push(next.status);
	});
	const stages = result.taskBuild!.parts.flatMap((part) =>
		part.stages.map((row) => `${part.component}: ${row.stage} ${row.result} ${row.actor}`)
	);
	return { result, saved, stages };
}

const works = (calls: string[]) =>
	calls.filter((call) => call.startsWith('work')).map((call) => call.split(' ')[2]);

describe('bottom-up task build', () => {
	test('a parent task is queued with the props its landed children declare', async () => {
		const fake = fakePorts();
		await run(receiptFixture(), fake);
		const brief = (id: string) =>
			String(fake.added.find((input) => String(input.id).endsWith(id))?.instructions);
		// Pill lands in the first wave, so the List row brief of the next wave can quote it.
		expect(brief('-list-row')).toContain(
			'$props(); // packages/hub/src/components/shared-primitives/Pill.svelte'
		);
		expect(brief('-pill')).toContain('Composes: none');
	});

	test('every part gets its own contract, Haiku code turn and tester, leaves first', async () => {
		const fake = fakePorts();
		const { result, saved, stages } = await run(receiptFixture(), fake);
		expect(fake.calls.slice(0, 3)).toEqual([
			'feature build-zv81my49pj',
			'register Pill,ListRow,HubListsHeader,HubListsListsTable,HubListsPage',
			'add build-zv81my49pj-pill'
		]);
		expect(fake.calls).toContain(
			'work build-zv81my49pj hub.Pill packages/hub/test/components/shared-primitives/pill.test.ts'
		);
		expect(works(fake.calls)).toEqual([
			'hub.Pill',
			'hub.HubListsHeader',
			'hub.ListRow',
			'hub.HubListsListsTable',
			'hub.HubListsPage'
		]);
		expect(stages.slice(0, 3)).toEqual([
			'Pill: contracts pass harness task add',
			'Pill: code pass claude-haiku-5-5',
			'Pill: tester pass harness task check'
		]);
		expect(stages).toHaveLength(15);
		expect(result).toMatchObject({ status: 'built', costUsd: 2.5 });
		expect(result.taskBuild!.parts.at(-1)).toMatchObject({
			module: 'hub.HubListsPage',
			checkpoint: 'beef'
		});
		expect(saved.at(-1)).toBe('built');
	});

	test('a reused component is skipped', async () => {
		const receipt = receiptFixture();
		receipt.taskBuild!.parts[0].reused = true;
		const fake = fakePorts();
		await run(receipt, fake);
		expect(works(fake.calls)[0]).toBe('hub.ListRow');
	});
});

describe('bottom-up task build retry', () => {
	test('a failed tester gets one automatic Haiku retry before the parts that use it', async () => {
		let pillTurns = 0;
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.Pill' || ++pillTurns > 1 }));
		const { result, stages } = await run(receiptFixture(), fake);
		expect(fake.calls.filter((call) => call.includes('pill'))).toEqual([
			'add build-zv81my49pj-pill',
			'work build-zv81my49pj hub.Pill packages/hub/test/components/shared-primitives/pill.test.ts',
			'retry build-zv81my49pj-pill',
			'work build-zv81my49pj hub.Pill packages/hub/test/components/shared-primitives/pill.test.ts'
		]);
		expect(stages.slice(2, 5)).toEqual([
			'Pill: tester fail harness task check',
			'Pill: code pass claude-haiku-5-5',
			'Pill: tester pass harness task check'
		]);
		expect(result.taskBuild!.parts[0].stages[2]).toMatchObject({ cause: 'code' });
		expect(result.status).toBe('built');
	});
});

describe('bottom-up task build stops', () => {
	test('a refused task stops before any model is called', async () => {
		const fake = fakePorts({}, { add: 'Module hub.Pill is not active at HEAD.' });
		const { result, stages } = await run(receiptFixture(), fake);
		expect(works(fake.calls)).toEqual([]);
		expect(stages).toEqual([
			'Pill: contracts fail harness task add',
			'HubListsHeader: contracts fail harness task add'
		]);
		expect(result.status).toBe('build-blocked');
		expect(result.taskBuild!.parts[0].stages[0]).toMatchObject({ cause: 'contract' });
	});

	test('a second tester failure blocks the build and names the contract or test as the cause', async () => {
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.Pill' }));
		const { result } = await run(receiptFixture(), fake);
		expect(works(fake.calls).sort()).toEqual(['hub.HubListsHeader', 'hub.Pill', 'hub.Pill']);
		expect(result.status).toBe('build-blocked');
		expect(result.taskBuild!.parts[0].stages.at(-1)).toMatchObject({
			stage: 'tester',
			result: 'fail',
			cause: 'contract'
		});
	});

	test('the budget stops the build before the next wave starts', async () => {
		const receipt = receiptFixture();
		receipt.budgetUsd = 1;
		const fake = fakePorts();
		const { result } = await run(receipt, fake);
		expect(works(fake.calls)).toEqual(['hub.Pill', 'hub.HubListsHeader']);
		expect(result).toMatchObject({ status: 'build-blocked', costUsd: 1 });
		expect(result.taskBuild!.parts[1].stages[0]).toMatchObject({
			actor: 'budget',
			cause: 'budget'
		});
	});
});

describe('task build continue', () => {
	test('continue retries the blocked part and keeps the parts that passed', async () => {
		const receipt = receiptFixture();
		await run(
			receipt,
			fakePorts((module) => ({ checkPassed: module !== 'hub.ListRow' }))
		);
		const again = fakePorts();
		const { result } = await run(receipt, again);
		expect(again.calls.slice(0, 2)).toEqual([
			'retry build-zv81my49pj-list-row',
			'work build-zv81my49pj hub.ListRow packages/hub/test/components/shared-primitives/list-row.test.ts'
		]);
		expect(works(again.calls)).toEqual([
			'hub.ListRow',
			'hub.HubListsListsTable',
			'hub.HubListsPage'
		]);
		expect(again.calls.filter((call) => call.startsWith('land'))).toEqual([
			'land ListRow',
			'land HubListsListsTable',
			'land HubListsPage'
		]);
		expect(result.status).toBe('built');
	});
});
