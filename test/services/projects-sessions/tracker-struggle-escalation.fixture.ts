import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import type {
	TrackerDispatchPolicy,
	TrackerRunReceipt
} from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { trackerFleetMachineStore } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { trackerQuotaUsage } from '../../../src/utils/projects-sessions/trackerQuotaUsage';
import { resourceSample } from '../../support/trackerMachineFixture';

export const minute = 60_000;
export const hour = 60 * minute;
export const baseNow = Date.parse('2026-12-06T11:20:00Z');
export const hostNode = 'dcnuc3';

export const agyTrustScreen =
	'Accessing workspace:\n\nDo you trust the contents of this project?\n\n> Yes, I trust this folder\n  No, exit\n';

export const geminiIdleScreen =
	'Antigravity CLI\n──────────────\n> Auto mode: edits & safe commands auto-approved (shift+tab to cycle)\n──────────────\n? for shortcuts   auto · Gemini 4 Hydrogen · high';

export function makeMockPane(
	itemId: string,
	runId: number,
	overrides: Partial<WatchdogPane> = {}
): WatchdogPane {
	return {
		name: `auto-${itemId.slice(0, 6)}-r${runId}`,
		key: `pane-${itemId.slice(0, 6)}-${runId}`,
		activity: baseNow - 5 * minute,
		createdAt: baseNow - 2 * hour,
		live: true,
		runnerSocket: true,
		readable: true,
		ready: true,
		attached: false,
		currentCommand: 'agy',
		x: 2,
		y: 2,
		screen: geminiIdleScreen,
		...overrides
	};
}

function mockPolicy(): Omit<TrackerDispatchPolicy, 'node' | 'now' | 'hub'> {
	return {
		timezone: 'Europe/Lisbon',
		chooseHost: () => ({ node: hostNode, why: 'mock host' }),
		admit: () => null,
		pickModel: (item) => {
			const [model, effort = 'medium'] = (item.model ?? 'gemini-4-hydrogen:medium').split(':');
			return {
				rung: { id: model, cli: 'gemini', model, effort, pinned: Boolean(item.model) },
				kind: item.task_type ?? 'default',
				reason: `mock pick ${model}:${effort}`
			};
		},
		retryModel: (_item, run) => ({
			id: run.rung,
			cli: run.cli === 'none' ? 'claude' : run.cli,
			model: run.model,
			effort: run.effort ?? 'medium'
		})
	};
}

function writeMockDriver(root: string, panesPath: string, actionsLog: string): string {
	const driverPath = join(root, 'mock-watchdog-driver.mjs');
	const script = [
		`#!${process.execPath}`,
		`import { appendFileSync, readFileSync } from 'node:fs';`,
		`const op = process.argv[2], input = JSON.parse(readFileSync(0, 'utf8'));`,
		`if (op === 'watchdog-scan') process.stdout.write(readFileSync(${JSON.stringify(panesPath)}, 'utf8'));`,
		`else { appendFileSync(${JSON.stringify(actionsLog)}, JSON.stringify({ op, ...input }) + '\\n'); process.stdout.write(JSON.stringify({ sent: true })); }`
	].join('\n');
	writeFileSync(driverPath, script, { mode: 0o700 });
	return driverPath;
}

export function createMockWatchdogRuntime(
	root: string,
	getNow: () => number,
	getPanes: () => WatchdogPane[]
) {
	const db = new DatabaseSync(':memory:');
	const panesPath = join(root, 'panes.json');
	const actionsLog = join(root, 'actions.ndjson');
	const driverPath = writeMockDriver(root, panesPath, actionsLog);
	const stoppedRuns: number[] = [];
	const runtime = new TrackerNativeRuntimeService(db, {
		node: hostNode,
		role: 'hub',
		now: getNow,
		machineSampler: { sample: async (at: number) => resourceSample(at, {}) },
		syncResponder: {
			auth: new TrackerSyncAuthService('tracker-struggle-test-secret-key'),
			now: getNow,
			machines: trackerFleetMachineStore()
		},
		quotaUsage: (runsRepo) => (at) => {
			const stored = runsRepo.localQuotaEscalations() as never[];
			return { at, sources: ['gemini'], ...trackerQuotaUsage([], at, stored) };
		},
		hostEffects: { watchdog: { driver: driverPath, transcriptRoots: [] } },
		dispatch: {
			policy: mockPolicy(),
			runner: {
				start: async ({ run }) => ({
					type: 'session',
					session: {
						key: `${run.item_id}:${run.attempt}`,
						id: `mock-${run.id}`,
						startedAt: getNow(),
						state: 'live'
					}
				}),
				observe: async () => undefined,
				stop: async (run) => {
					stoppedRuns.push(run.id);
					return true;
				}
			}
		}
	});
	const items = new TrackerItemReadRepository(db, getNow);
	const runs = new TrackerRunReadRepository(db, hostNode);
	const syncPanes = () => writeFileSync(panesPath, JSON.stringify(getPanes()));
	syncPanes();
	return { db, runtime, items, runs, stoppedRuns, syncPanes, actionsLog };
}

export interface SeedRunOpts {
	id: number;
	itemId: string;
	model?: string;
	effort?: string;
	attempt?: number;
	startedAt?: number;
	state?: TrackerRunReceipt['state'];
	outcome?: TrackerRunReceipt['outcome'];
	failureReason?: string | null;
	endedAt?: number | null;
	escalatedFrom?: number | null;
}

export function seedLiveRun(db: DatabaseSync, opts: SeedRunOpts) {
	const {
		id,
		itemId,
		model = 'gemini-4-hydrogen',
		effort = 'high',
		attempt = 1,
		startedAt = baseNow - 2 * hour,
		state = 'running',
		outcome = null,
		failureReason = null,
		endedAt = null,
		escalatedFrom = null
	} = opts;
	const token = `tok-${itemId.slice(0, 6)}-${id}`;
	const tmux = `auto-${itemId.slice(0, 6)}-r${id}`;
	db.prepare(
		"INSERT INTO runs(id,item_id,auto_token,attempt,rung,cli,model,effort,pinned,kind,state,outcome,failure_reason,queued_at,started_at,ended_at,tmux,escalated_from) VALUES (?,?,?,?,?,'gemini',?,?,1,'task',?,?,?,?,?,?,?,?)"
	).run(
		id,
		itemId,
		token,
		attempt,
		model,
		model,
		effort,
		state,
		outcome,
		failureReason,
		startedAt - 1_000,
		startedAt,
		endedAt,
		tmux,
		escalatedFrom
	);
	return token;
}

export type WatchdogRuntimeCtx = ReturnType<typeof createMockWatchdogRuntime>;

export async function tickEscalation(
	root: string,
	setup: (
		ctx: WatchdogRuntimeCtx,
		setPanes: (p: WatchdogPane[]) => void,
		setNow: (at: number) => void
	) => void | Promise<void>
) {
	let now = baseNow;
	let panes: WatchdogPane[] = [];
	const ctx = createMockWatchdogRuntime(
		root,
		() => now,
		() => panes
	);
	const setPanes = (next: WatchdogPane[]) => {
		panes = next;
		ctx.syncPanes();
	};
	try {
		await setup(ctx, setPanes, (at) => {
			now = at;
		});
		now = baseNow;
		ctx.syncPanes();
		await ctx.runtime.watchdog!.tick(new AbortController().signal);
		return { ...ctx, advance: (ms: number) => (now += ms), setPanes };
	} catch (error) {
		ctx.db.close();
		throw error;
	}
}
