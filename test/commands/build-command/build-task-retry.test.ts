import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

async function run(receipt: LiveReceipt, fake: ReturnType<typeof fakePorts>) {
	const save = async () => undefined;
	return { result: await runTaskBuild(receipt, buildPlanFixture(), fake.ports, save) };
}

const works = (calls: string[]) =>
	calls.filter((call) => call.startsWith('work')).map((call) => call.split(' ')[2]);

/** ListRow as the worker leaves it after its first turn and its repair both fail the check. */
const spentListRow = (module: string) =>
	module === 'hub.ListRow'
		? {
				status: 'failed',
				error: 'Declared task check failed after 2 rounds.',
				checkPassed: false,
				turns: 2
			}
		: { checkPassed: true, turns: 1 };
const turnsOf = (fake: ReturnType<typeof fakePorts>, module: string) =>
	fake.turns.filter(([name]) => name === module).map(([, allowed]) => allowed);

describe('the part retry ladder spans builds', () => {
	test('a part gets three steps of two judged turns, and continue never gives it more', async () => {
		const receipt = receiptFixture();
		const first = fakePorts(spentListRow);
		await run(receipt, first);
		expect(turnsOf(first, 'hub.ListRow')).toEqual([2, 2, 2]);
		const again = fakePorts();
		const { result } = await run(receipt, again);
		expect(works(again.calls)).not.toContain('hub.ListRow');
		expect(result.status).toBe('build-blocked');
		expect(again.notes.join('\n')).toContain('ListRow | none | retry spent');
	});

	test('a part judged on one step is retried with the steps it has left', async () => {
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.Pill', turns: 1 }));
		await run(receiptFixture(), fake);
		expect(turnsOf(fake, 'hub.Pill')).toEqual([2, 2, 2]);
	});

	test('a part that stays failed is marked and handed to the failure doctor once', async () => {
		const receipt = receiptFixture();
		const first = fakePorts(spentListRow);
		const { result } = await run(receipt, first);
		expect(first.handed).toEqual(['ListRow']);
		const failed = result.taskBuild!.parts.find((part) => part.component === 'ListRow')!;
		expect(failed.handoff).toMatchObject({ evidence: '/evidence/ListRow', doctor: 'doctor1234' });
		const again = fakePorts();
		await run(receipt, again);
		expect(again.handed).toEqual([]);
	});

	test('a lost network or a refused budget is not handed over as the part failing', async () => {
		const receipt = receiptFixture();
		receipt.budgetUsd = 1;
		const fake = fakePorts();
		await run(receipt, fake);
		expect(fake.handed).toEqual([]);
		const offline = fakePorts((module) =>
			module === 'hub.Pill'
				? { status: 'failed', error: 'fetch failed', checkPassed: false, turns: 0 }
				: {}
		);
		await run(receiptFixture(), offline);
		expect(offline.handed).toEqual([]);
	});
});

describe('task build continue', () => {
	test('continue retries the blocked part with the steps it has left and keeps the parts that passed', async () => {
		const receipt = receiptFixture();
		// A lost login spends no step: the part is blocked with its whole ladder still to climb.
		const stopped = { status: 'failed', error: 'Invalid API key · Please run /login', costUsd: 0 };
		await run(
			receipt,
			fakePorts((module) => (module === 'hub.ListRow' ? { ...stopped, checkPassed: false } : {}))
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
