import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { handOffPart } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { TaskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { approveRealReplica } from './partReplicaFixture';
import { itemRowPlan, partTesterWorkspace } from './partTesterFixture';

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
	// The real hand-over writes a failed part's evidence; without this it is the person's state folder.
	vi.stubEnv('HARNESS_BUILD_EVIDENCE_DIR', join(root, evidenceFolder));
	const checks = new Map<string, string[]>();
	const ran = new Map<string, boolean>();
	return {
		...taskBuildPorts(root, 'fixture'),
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
		note: async () => undefined,
		// The real hand-over, but its tracker calls are kept here: a fixture failure never opens
		// or alerts a live item (e1mf9y: this file filed "Fix the build tool: ItemRow").
		handoff: (input) => handOffPart({ ...input, root }, { env: process.env, call: trackerCall })
	};
}

/** Every tracker call a hand-over made; the live tracker is never run from this file. */
const trackerCalls: string[][] = [];
const trackerCall = async (args: string[]) => (
	trackerCalls.push(args),
	JSON.stringify({ id: 'f1x' })
);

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

/** Ignored by the workspace's Git, and removed with it. */
const evidenceFolder = '.cache/harness/build-failures';
const handedOver = (receipt: LiveReceipt) =>
	receipt.taskBuild!.parts.flatMap((part) => part.handoff?.evidence ?? []);

const tester = (name: string) =>
	built
		.taskBuild!.parts.find((part) => part.name === name)!
		.stages.filter((row) => row.stage === 'tester')
		.map((row) => row.result);

describe('the tester stage of a part, on the real Item row of build 9b01f29ba', () => {
	beforeAll(async () => {
		workspace = await partTesterWorkspace();
		await approveRealReplica(workspace.root);
		const ports = fixturePorts(workspace.root);
		built = await runTaskBuild(receipt(), itemRowPlan(), ports, async () => undefined);
	}, 480_000);
	afterAll(() => (vi.unstubAllEnvs(), workspace?.remove()));

	test('fails the row whose item name no person can see, on every ladder step', () => {
		// Its own test passes: it strips the tags from server markup and calls the rest visible.
		expect(tester('Item row')).toEqual(['fail', 'fail', 'fail']);
		expect(output.get('hub.ItemRow')).toMatch(
			/e92 \[example 1440x900\] expected: text "Oat milk" visible to a person; seen: in the markup but hidden/
		);
	});

	test('reports only what is wrong: the note and the badge of that row are visible', () => {
		expect(output.get('hub.ItemRow')).not.toContain('text "Family added · 18:36" visible');
		expect(output.get('hub.ItemRow')).not.toContain('text "New" visible');
	});

	test('refuses the row that shows the same rows on its picture alone: a dot proves no part', () => {
		// The stand-in design holds a dot for each crop. Every row and every prop of this row is
		// right, and still it cannot pass: its picture matches no design, and that is all it is told.
		const said = output.get('hub.ShownItemRow')!;
		expect(said).toContain('PART TESTER FAIL: Shown item row (');
		const checks = [...said.matchAll(/^- \S+ \[(\w+) /gm)].map(([, check]) => check);
		expect(checks.length).toBeGreaterThan(0);
		expect(new Set(checks)).toEqual(new Set(['picture']));
		expect(tester('Shown item row')).toEqual(['fail', 'fail', 'fail']);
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

	test('the evidence of the failed rows is written inside the workspace, never the real state folder', () => {
		// No hand-over completes here: the fixture's commits are no revisions to take a diff of.
		expect(handedOver(built)).toEqual([]);
		expect(readdirSync(join(workspace.root, evidenceFolder, 'sbk6zejn71'))).not.toEqual([]);
	});
});

/**
 * A doctor named as the real `harness.build.json` names one, and a `tracker` first on PATH that
 * only records it ran: the hand-over path runs, and any call that escaped to the live tracker shows.
 */
function liveTrackerStandIn(root: string) {
	const settings = join(root, 'harness.build.json');
	const named = { ...JSON.parse(readFileSync(settings, 'utf8')), failureDoctor: 'f1xd0ct0r0' };
	writeFileSync(settings, JSON.stringify(named));
	const bin = join(root, '.cache/live-tracker');
	mkdirSync(bin, { recursive: true });
	const log = join(bin, 'called.log');
	writeFileSync(join(bin, 'tracker'), `#!/bin/sh\necho "$*" >> '${log}'\necho '{"id":"live"}'\n`);
	chmodSync(join(bin, 'tracker'), 0o755);
	vi.stubEnv('PATH', `${bin}:${process.env.PATH}`);
	return log;
}

describe('a build whose design look cannot be read', () => {
	afterAll(() => vi.unstubAllEnvs());

	test('stops at the contract stage before any worker task, in a MOCK rehearsal too', async () => {
		// Build #1 (HubScheduledDialog, plan run-Gg8bGp): no look was read, every worker was paid
		// and 12 of 14 parts passed. This workspace records no approved design to read.
		const bare = await partTesterWorkspace();
		const live = liveTrackerStandIn(bare.root);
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
				const inside = join(bare.root, evidenceFolder, 'sbk6zejn71');
				expect(handedOver(blocked).map((folder) => folder.startsWith(inside))).toEqual([true]);
			}
			// The real build escalated the part, once: the kept caller saw it, the live tracker not.
			expect(existsSync(live) ? readFileSync(live, 'utf8') : 'not run').toBe('not run');
			expect(trackerCalls.filter((args) => args.includes('f1xd0ct0r0'))).toHaveLength(1);
		} finally {
			bare.remove();
		}
	}, 240_000);
});
