import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { TaskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { approveRealReplica } from './partReplicaFixture';
import { dropPictures, itemRowPlan, partTesterWorkspace } from './partTesterFixture';

const target = 'packages/hub/src/routes/lists/[listId]/+page.svelte';
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const output = new Map<string, string>();
let built: LiveReceipt;

/**
 * The build's own stages over the real plan, with one stand-in: no model is called. The parts
 * are already written (the real Item row of build 9b01f29ba, given the example props its own
 * test renders, and a row that shows its name), so
 * a worker turn only does what the task machinery does after a turn: run the check the build
 * queued for that part, in the task's working folder, and report whether it passed.
 */
function fixturePorts(root: string): TaskBuildPorts {
	const checks = new Map<string, string[]>();
	const ran = new Map<string, boolean>();
	const live = taskBuildPorts(root, 'fixture');
	return {
		...live,
		// The stand-in design is empty boxes: no crop of it proves a part, so the rows the contract
		// stage fixed are judged here without their pictures, hashed again as the build hashes them.
		judge: async (plan, target) => {
			const judge = await live.judge(plan, target);
			if (judge) dropPictures(root);
			return judge && { ...judge, hash: await partTesterHash(root, judge.rows) };
		},
		feature: async () => undefined,
		registerTargets: async (targets) =>
			targets.map((row) => ({ module: `hub.${row.title}`, commit: 'c0ffee' })),
		add: async (input) => {
			const check = input.check as { argv: string[] };
			checks.set(String(input.module), check.argv);
		},
		retry: async () => undefined,
		work: async (_worker, module) => {
			const [program, ...args] = checks.get(module) ?? [];
			if (!/ItemRow$/.test(module)) return { status: 'review', costUsd: 0, checkPassed: false };
			if (!ran.has(module)) {
				const check = spawnSync(program, args, { cwd: root, encoding: 'utf8', timeout: 240_000 });
				output.set(module, `${check.stdout}\n${check.stderr}`);
				ran.set(module, check.status === 0);
			}
			return { status: 'review', checkpoint: 'beef', costUsd: 0, checkPassed: ran.get(module)! };
		},
		land: async () => 'f00d',
		note: async () => undefined
	};
}

function receipt(): LiveReceipt {
	const plan = itemRowPlan();
	return {
		kind: 'page',
		name: plan.name,
		goal: 'Build the list detail page',
		item: 'sbk6zejn71',
		budgetUsd: 5,
		stages: ['inventory', 'design', 'review', 'contracts', 'check-data', 'code', 'tester'],
		schemaVersion: 1,
		mode: 'live',
		inventory: {} as LiveReceipt['inventory'],
		status: 'awaiting-design',
		costUsd: 0,
		inventoryMinutes: 0,
		taskBuild: newTaskBuild('sbk6zejn71', plan, target, {
			codeModel: 'claude-haiku-5-5',
			intelligence: 'medium',
			// The row's own parts were built in an earlier wave; only the two rows are judged here.
			exists: (path) => /(TickCheckbox|DragHandleButton|NewBadge)\.svelte$/.test(path)
		})
	};
}

const tester = (name: string) =>
	built
		.taskBuild!.parts.find((part) => part.name === name)!
		.stages.filter((row) => row.stage === 'tester')
		.map((row) => row.result);

describe('the tester stage of a part, on the real Item row of build 9b01f29ba', () => {
	beforeAll(async () => {
		workspace = await partTesterWorkspace();
		approveRealReplica(workspace.root);
		const ports = fixturePorts(workspace.root);
		built = await runTaskBuild(receipt(), itemRowPlan(), ports, async () => undefined);
	}, 480_000);
	afterAll(() => workspace?.remove());

	test('fails the row whose item name no person can see, on both attempts', () => {
		// Its own test passes: it strips the tags from server markup and calls the rest visible.
		expect(tester('Item row')).toEqual(['fail', 'fail']);
		expect(output.get('hub.ItemRow')).toMatch(
			/e92 \[example 1440x900\] expected: text "Oat milk" visible to a person; seen: in the markup but hidden/
		);
	});

	test('reports only what is wrong: the note and the badge of that row are visible', () => {
		expect(output.get('hub.ItemRow')).not.toContain('text "Family added · 18:36" visible');
		expect(output.get('hub.ItemRow')).not.toContain('text "New" visible');
	});

	test('passes a row that shows the same rows and takes them from its props', () => {
		expect(output.get('hub.ShownItemRow')).toContain('PART TESTER PASS: Shown item row (5 rows)');
		expect(tester('Shown item row')).toEqual(['pass']);
	});

	test('the receipt names the fixed rows and the hash of rows and tester', () => {
		expect(built.taskBuild).toMatchObject({
			judge: {
				rows: 'output/build-plans/HubListDetailPage/run-fixture/part-rows.json',
				hash: expect.stringMatching(/^[0-9a-f]{64}$/)
			}
		});
		expect(built.status).toBe('build-blocked');
	});
});

describe('a build whose design look cannot be read', () => {
	afterAll(() => vi.unstubAllEnvs());

	test('stops at the contract stage before any worker task, in a MOCK rehearsal too', async () => {
		// Build #1 (HubScheduledDialog, plan run-Gg8bGp): no look was read, every worker was paid
		// and 12 of 14 parts passed. This workspace records no approved design to read.
		const bare = await partTesterWorkspace();
		const refusal =
			/^The design's look could not be read for any part of HubListDetailPage: No approved design is available for HubListDetailPage\..* no part work was started\. Re-plan the page \(harness plan page HubListDetailPage\) and build again\.$/;
		try {
			for (const mock of ['', '1']) {
				vi.stubEnv('HARNESS_BUILD_MOCK_RUNNER', mock);
				const calls: string[] = [];
				const ports: TaskBuildPorts = {
					...fixturePorts(bare.root),
					add: async () => void calls.push('add'),
					work: async () => (
						calls.push('work'),
						{ status: 'review', costUsd: 0, checkPassed: false }
					)
				};
				const blocked = await runTaskBuild(receipt(), itemRowPlan(), ports, async () => undefined);
				expect(calls).toEqual([]);
				expect(blocked.status).toBe('build-blocked');
				expect(blocked.taskBuild!.judge).toBeUndefined();
				const stages = blocked.taskBuild!.parts.flatMap((part) => part.stages);
				const row = { stage: 'contracts', actor: 'harness build prepare', result: 'fail' };
				expect(stages).toMatchObject([{ ...row, cause: 'contract' }]);
				expect(stages[0].detail).toMatch(refusal);
			}
		} finally {
			bare.remove();
		}
	}, 240_000);
});
