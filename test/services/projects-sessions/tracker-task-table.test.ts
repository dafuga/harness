import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { readTrackerRunEndpoint } from '../../../src/services/projects-sessions/tracker-local-api-service/readTrackerRunEndpoint';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { trackerItemViews } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerLaunchWait';
import { trackerTaskTable } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTaskTable';
import { parseTrackerModelStatus } from '../../../src/utils/agents-providers/parseTrackerModelStatus';
import { pickTrackerModel } from '../../../src/utils/agents-providers/pickTrackerModel';
import { configuredLaunchRuntime } from '../../support/trackerLaunchConfigFixture';
import { quotaHost, quotaNode } from '../../support/trackerQuotaPauseFixture';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';
import { withTempDir } from '../../support/temporary';

// The rules block as model-status.md states it on the hub.
const rules = `# Model status

## Task-type rules (Daniel 28 Nov 2026 19:3x Europe/Lisbon, PERMANENT; override the tables below)

Daniel: "for design tasks, I think we should stick with Fable."

| Task type | Model |
| --- | --- |
| Chief of Staff, coordinator and orchestrator sessions (steer other sessions, split work, write contracts, run a pipeline) | Claude Opus 5.5 (\`claude-opus-5-5\`), high |
| Design (mockups, visual design, dashboard/screen designs, design review) | Claude Fable 5.2 (\`claude-fable-5-2\`), high |
| Everything else | Cheapest model that works for the task (tables below), then go up one rung at a time on failure |
| Really difficult tasks Opus is struggling with (failed twice or a model-quality incident) | Try Claude Fable 5.2 high, Codex Astra (\`gpt-6.2-astra\`), or a smarter Gemini model such as Carbon |
| Deploys (unchanged) | BuildFlexity: Opus 5.5 high. Others: Sonnet 5.5 high |
| Daniel names a model for a task | That model, always (explicit \`--model\` wins over every rule and preference) |

## Older table

| Coordinator | Claude Haiku 5.5 (\`claude-haiku-5-5\`), low |
`;
const parsed = {
	coordinator: 'claude-opus-5-5:high',
	design: 'claude-fable-5-2:high',
	deployBuildflexity: 'opus:high',
	deploy: 'sonnet:high'
};
const cheaper = rules.replace(
	'Claude Opus 5.5 (`claude-opus-5-5`), high',
	'Claude Sonnet 5.5 (`claude-sonnet-5-5`), high'
);
const start = Date.parse('2026-11-28T20:00:00Z');

test('the top-level Neon directive preserves the named task rows and falls back without Gemini', () => {
	const taskTable = parseTrackerModelStatus(
		`## DEFAULT = GEMINI 4 NEON (Daniel 29 Nov 2026 22:2x)\n\n${rules}`
	);
	expect(taskTable).toEqual({ ...parsed, defaultGemini: 'neon' });
	const ordinary = { title: 'Add CSV export to the report' };
	const options = { taskTable, geminiPlacement: 'neon' as const };
	expect(pickTrackerModel(ordinary, options).rung).toMatchObject({
		model: 'gemini-4-neon',
		effort: 'low'
	});
	expect(pickTrackerModel(ordinary, { taskTable }).rung.cli).toBe('codex');
	expect(pickTrackerModel({ title: 'Coordinate the release' }, options).rung.cli).toBe('claude');
});

test('reads only the coordinator, design and deploy rows of the Task-type rules table', () => {
	expect(parseTrackerModelStatus(rules)).toEqual(parsed);
	expect(parseTrackerModelStatus('# Notes\n| Design | Claude Fable 5.2 high |')).toEqual({});
	expect(
		parseTrackerModelStatus(rules.replace('Others: Sonnet 5.5 high', 'ask'))
	).not.toHaveProperty('deploy');
});

test('the table sets the fixed routes, and Codex rows wait for the preference to end', () => {
	const item = { title: 'Coordinate the synthetic push' };
	const taskTable = { coordinator: 'gpt-6.2-sol:high' };
	const now = start;
	expect(pickTrackerModel(item, { now, taskTable }).rung.model).toBe('gpt-6.2-sol');
	const preferred = { now, taskTable, claudePreferredUntil: '2026-11-29T21:00:00Z' };
	expect(pickTrackerModel(item, preferred).rung.model).toBe('claude-opus-5-5');
});

test('the hub rereads the file, and keeps the last good table when it cannot', () =>
	withTempDir('hnt-task-table-', async (root) => {
		const host = quotaHost(root);
		host.clock.now = start;
		const file = join(root, 'model-status.md');
		const model = async () => {
			host.queue('coordinate1', { title: 'Coordinate the synthetic push' });
			return (await host.api('GET', '/items/coordinate1/pick')).body.model as string;
		};
		try {
			expect(await model()).toBe('claude-opus-5-5');
			writeFileSync(file, cheaper);
			expect(await model()).toBe('claude-sonnet-5-5');
			writeFileSync(file, 'the table is gone');
			expect(await model()).toBe('claude-sonnet-5-5');
			await host.tick();
			expect(host.database.prepare('SELECT model FROM runs').get()).toEqual({
				model: 'claude-sonnet-5-5'
			});
			expect((await host.api('GET', '/autolaunch')).body).toBeDefined();
			writeFileSync(file, '## EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF\n' + rules);
			expect(await model()).toBe('gpt-6.3-astra');
		} finally {
			host.database.close();
		}
	}));

test("the hub's table reaches another computer over its hub link", () =>
	withTempDir('hnt-task-table-sync-', async (root) => {
		const file = join(root, 'model-status.md');
		writeFileSync(file, rules);
		const databases = [new DatabaseSync(':memory:'), new DatabaseSync(':memory:')];
		let clock = Date.now();
		const hub = new TrackerNativeRuntimeService(databases[0], {
			node: quotaNode,
			role: 'hub',
			now: () => clock,
			storage: { databaseId: () => 'fixture-hub' },
			ladderConfig: { autolaunch: { modelStatusFile: file } },
			syncResponder: { auth: new TrackerSyncAuthService(fixtureSecret) }
		});
		const direct = wire(hub.sync!);
		const spoke = new TrackerNativeRuntimeService(databases[1], {
			node: 'harbor-mbp-2',
			role: 'spoke',
			now: () => clock,
			storage: { databaseId: () => 'fixture-spoke' },
			links: [
				{
					secret: fixtureSecret,
					pullWaitSeconds: 0,
					transport: async (request) => {
						await delay(5);
						return direct(request);
					}
				}
			]
		});
		const lifetime = new AbortController();
		const links = spoke.runLinks(lifetime.signal);
		const received = (expected: object) =>
			vi.waitFor(() => expect(trackerTaskTable(spoke.store, undefined, clock)).toEqual(expected), {
				timeout: 4000,
				interval: 20
			});
		try {
			await received(parsed);
			clock += 1000;
			writeFileSync(file, cheaper);
			await received({ ...parsed, coordinator: 'claude-sonnet-5-5:high' });
			clock += 1000;
			writeFileSync(file, '## EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF\n' + rules);
			await received({ defaultAstra: true });
		} finally {
			lifetime.abort();
			await links;
			for (const database of databases) database.close();
		}
	}));

function neonPickApi(root: string, file: string, now: number) {
	const { database, runtime } = configuredLaunchRuntime(root);
	const quota = { at: now, sonnet: true, gemini: 80, 'antigravity-claude-gpt': 80 };
	runtime.store.writeMeta({ tracker_antigravity_quota: JSON.stringify(quota) });
	const native = {
		agy: `${root}/agy`,
		codex: `${root}/codex`,
		claude: `${root}/claude`,
		profile: root
	};
	const managed = { tmux: `${root}/tmux`, stateDirectory: root, trackerBinDirectory: root, native };
	const ladderConfig = { autolaunch: { modelStatusFile: file } };
	const policy = trackerHostModelPolicy(
		runtime.store,
		{ managed, repositories: {} },
		{ ladderConfig, now: () => now }
	);
	const views = trackerItemViews(
		{ ...runtime, ladderConfig, now: () => now } as never,
		policy.pickModel
	);
	const api = {
		items: new TrackerItemReadRepository(database, () => now),
		runs: new TrackerRunReadRepository(database, quotaNode),
		ladderConfig,
		...views
	};
	return { database, runtime, api };
}

test('policy-aware tracker pick honors Neon routing after a failed managed Muse session', () =>
	withTempDir('hnt-neon-pick-', (root) => {
		const file = join(root, 'model-status.md');
		writeFileSync(file, `## DEFAULT = GEMINI 4 NEON\n\n${rules}`);
		const now = start;
		const { database, runtime, api } = neonPickApi(root, file, now);
		try {
			runtime.store.appendLocal({
				itemId: 'pick5301',
				fields: {
					title: 'Fix tracker recovery routing',
					kind: 'task',
					status: 'open',
					computer: quotaNode
				}
			});
			database
				.prepare(
					`INSERT INTO runs (id, item_id, auto_token, attempt, rung, cli, model, effort, state, outcome, failure_reason, queued_at, started_at, ended_at)
					 VALUES (5301, 'pick5301', 'tok', 1, 'ember', 'muse', 'muse-ember-1.1', 'max', 'finished', 'failed', 'session exited without tracker done (exit 0)', ?, ?, ?)`
				)
				.run(now - 600_000, now - 540_000, now - 60_000);
			expect(readTrackerRunEndpoint(['items', 'pick5301', 'pick'], {}, api)).toMatchObject({
				model: 'gemini-4-neon'
			});
			runtime.store.appendLocal({ itemId: 'pick5301', fields: { model: 'gemini-4-neon:medium' } });
			expect(readTrackerRunEndpoint(['items', 'pick5301', 'pick'], {}, api)).toMatchObject({
				model: 'gemini-4-neon',
				effort: 'medium'
			});
		} finally {
			database.close();
		}
	}));
