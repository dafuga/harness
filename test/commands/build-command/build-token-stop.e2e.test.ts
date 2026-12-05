import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { handOffPart } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	PublishedPlan,
	TaskBuildPorts
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { planLookArtboard } from './partLookFixture';
import { partTesterWorkspace } from './partTesterFixture';
import { stranger, themeWithout } from './partTokenFixture';

const target = 'packages/hub/src/routes/lists/[listId]/+page.svelte';
const exists = () => false;
const options = { codeModel: 'claude-haiku-5-5', intelligence: 'medium' as const, exists };

const receipt = (plan: PublishedPlan): LiveReceipt => ({
	...{ kind: 'page', name: plan.name, goal: 'Build the chip card', item: 'sbk6zejn71' },
	...{ budgetUsd: 5, schemaVersion: 1, mode: 'live', status: 'awaiting-design' },
	stages: ['inventory', 'design', 'review', 'contracts', 'check-data', 'code', 'tester'],
	inventory: {} as LiveReceipt['inventory'],
	...{ costUsd: 0, inventoryMinutes: 0 },
	taskBuild: newTaskBuild('sbk6zejn71', plan, target, options)
});

afterEach(() => vi.unstubAllEnvs());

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

/*
 * The safety rule on the build's own path: the stages of `harness build` with the real contract
 * stage (rows, the design's look, the app's theme as the tester renders it) and a stand-in only
 * for the task queue and the worker, which count what would have been paid.
 */
test('a build whose design draws a colour no theme token is near pays no worker, in a MOCK rehearsal too', async () => {
	const workspace = await partTesterWorkspace();
	const refusal = new RegExp(
		`^The design of HubListDetailPage draws 1 colour no token of the app's light theme has: border ${stranger.line} .* no part work was started\\.`
	);
	try {
		const live = liveTrackerStandIn(workspace.root);
		const design = { phone: false, theme: themeWithout };
		const plan = await planLookArtboard(workspace.root, design, stranger.sheet);
		for (const mock of ['', '1']) {
			vi.stubEnv('HARNESS_BUILD_MOCK_RUNNER', mock);
			const paid: string[] = [];
			const trackerCalls: string[][] = [];
			const call = async (args: string[]) => {
				trackerCalls.push(args);
				return args[0] === 'check'
					? JSON.stringify({ open: [], ignored: [] })
					: JSON.stringify({ id: 'f1x' });
			};
			const ports: TaskBuildPorts = {
				...taskBuildPorts(workspace.root, 'fixture'),
				feature: async () => undefined,
				registerTargets: async (targets) =>
					targets.map((row) => ({ module: `hub.${row.title}`, commit: 'c0ffee' })),
				add: async () => void paid.push('add'),
				work: async () => (paid.push('work'), { status: 'review', costUsd: 0, checkPassed: false }),
				retry: async () => undefined,
				land: async () => 'f00d',
				note: async () => undefined,
				// The real hand-over, but its tracker calls stay here (alert, note, or add).
				handoff: (input) =>
					handOffPart({ ...input, root: workspace.root }, { env: process.env, call })
			};
			const blocked = await runTaskBuild(receipt(plan), plan, ports, async () => undefined);
			expect(paid).toEqual([]);
			expect(blocked.status).toBe('build-blocked');
			expect(blocked.taskBuild!.judge).toBeUndefined();
			const stages = blocked.taskBuild!.parts.flatMap((part) => part.stages);
			const row = { stage: 'contracts', actor: 'harness build prepare', result: 'fail' };
			expect(stages).toMatchObject([{ ...row, cause: 'contract' }]);
			expect(stages[0].detail).toMatch(refusal);
			// A fixture's refusal is no build's failure: its evidence never reaches the real folder,
			// and its handover never reaches the live tracker.
			const evidence = blocked.taskBuild!.parts.flatMap((part) => part.handoff?.evidence ?? []);
			const real = join(homedir(), '.local/state/harness/build-failures');
			expect(evidence).toHaveLength(1);
			expect(evidence.filter((path) => path.startsWith(real))).toEqual([]);
			expect(existsSync(live) ? readFileSync(live, 'utf8') : 'not run').toBe('not run');
			expect(trackerCalls.length > 0).toBe(mock === '');
		}
	} finally {
		workspace.remove();
	}
}, 240_000);
