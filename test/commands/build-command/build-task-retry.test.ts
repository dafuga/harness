import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import type { TaskRunner } from '../../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { ModuleTaskService } from '../../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import { moduleTaskFixture } from '../../support/moduleTaskFixture';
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

/** The part's file as round `round` leaves it; the fixture's scaffold names no round. */
const code = (round: number) => `export const orders = 1; // round${round}\n`;
/** Whose code a part's file holds: the scaffold's, or that of the round that wrote it. */
const whose = (part: string) => /round\d/.exec(part)?.[0] ?? 'scaffold';
/** The task's declared check, as the shared tester is a part's: no round of these passes it. */
const tester = {
	argv: [process.execPath, '-e', "process.exit(require('node:fs').existsSync('passed') ? 0 : 1)"]
};
const task = 'orders-validation';

/**
 * One part's tasks on a real queue, one round for each id in `tasks`, run as the build runs them:
 * the build's own retry of a task that ran before, then a worker run in a fresh task worktree.
 * `turn` is the coder. Gives what each round found in its folder before it wrote anything.
 */
async function roundsOf(tasks: string[], turn: (cwd: string, round: number) => Promise<void>) {
	const f = await moduleTaskFixture();
	const found: string[] = [];
	try {
		const service = new ModuleTaskService(f.root);
		await service.feature({ id: 'checkout', goal: 'Reliable checkout', tldr: 'Build orders.' });
		const input = JSON.parse(await readFile(await f.input({ check: tester }), 'utf8'));
		const runner: TaskRunner = {
			run: async ({ cwd, provider, model, intelligence }) => {
				const part = whose(await readFile(join(cwd, 'src/orders.ts'), 'utf8'));
				found.push(existsSync(join(cwd, 'outside.txt')) ? `${part}+stray` : part);
				await turn(cwd, found.length);
				return { provider, model, intelligence, text: 'Done', reportedModel: model };
			}
		};
		const options = { allowTaskChecks: true };
		const worker = new ModuleTaskWorkerService(f.root, runner, undefined, options);
		const { retry } = taskBuildPorts(f.root, 'zv81my49pj');
		for (const [index, id] of tasks.entries()) {
			if (tasks.indexOf(id) < index) await retry(id);
			else await service.add({ ...input, id });
			expect((await worker.once('build-zv81my49pj')).status).toBe('failed');
		}
	} finally {
		await f.dispose();
	}
	return found.join(' ');
}

describe('a round after a failed one', () => {
	test('opens the files its failed round left: failed by the tester, then cut short at the limit', async () => {
		// Build 1ye21rp7gq, SegmentedControl: round 1 was stopped at the part limit after a failed
		// check and round 2 failed the tester; rounds 2 and 3 each opened the scaffold and wrote it all.
		const found = await roundsOf([task, task, task], async (cwd, round) => {
			await writeFile(join(cwd, 'src/orders.ts'), code(round));
			if (round === 2) throw new Error('Task CLI interrupted.');
		});
		// The first round of a part still starts from the scaffold.
		expect(found).toBe('scaffold round1 round2');
	}, 60_000);

	test('carries over only the part’s own files, and only to a round of the same task', async () => {
		const found = await roundsOf([task, task, task, `${task}-r2`], async (cwd, round) => {
			await writeFile(join(cwd, 'src/orders.ts'), code(round));
			if (round === 2) await writeFile(join(cwd, 'outside.txt'), 'not a file of the part');
		});
		// The round the queue refused keeps nothing: round 3 opens what round 1 left, with no stray
		// file. A later build queues the part as a new task (-r2): it starts from the scaffold.
		expect(found).toBe('scaffold round1 round1 scaffold');
	}, 60_000);

	test('is told by its brief to repair those files, not to write the part again', async () => {
		const fake = fakePorts();
		await run(receiptFixture(), fake);
		const pill = fake.added.find((input) => String(input.id).endsWith('-pill'));
		const [file, own] = [
			'src/components/shared-primitives/Pill.svelte',
			'test/components/shared-primitives/pill.test.ts'
		];
		expect(String(pill?.instructions)).toContain(
			`a round after a failed one finds packages/hub/${file} and packages/hub/${own} as that round left them`
		);
	});
});
