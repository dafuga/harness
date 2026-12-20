import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { transcriptFiles } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTranscriptScan';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerContextHandoffs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import {
	readWatchdogAlerts,
	watchdogItem
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { sampleTrackerContexts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogContext';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type {
	WatchdogPane,
	WatchdogScan
} from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';
import {
	proveContinuation,
	seedHandoffItem,
	seedHandoffRun
} from '../../support/trackerContextContinuation';
import { proveManagedHostHandoff } from '../../support/trackerManagedHostHandoff';

const itemId = 'abc123def4';
const host = 'harbor-mbp-2';
const createdAt = 1_800_000_000_000;
const minute = 60_000;
const signal = new AbortController().signal;
const pane: WatchdogPane = {
	name: 'auto-abc123-r9',
	key: 'fixture:9',
	activity: createdAt,
	createdAt,
	x: 2,
	y: 2,
	live: true,
	runnerSocket: true,
	ready: true,
	readable: true,
	attached: false,
	currentCommand: 'codex',
	screen: 'fixture\n\n› \n\n40% context left'
};

test('samples active provider context at the exact pane directory and rejects ambiguity', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'watchdog-context-sample',
		() => withTempDir('hnt-watch-context-', proveSamples)
	));

async function proveSamples(root: string) {
	const codex = join(root, 'codex');
	const claude = join(root, 'claude');
	mkdirSync(codex);
	mkdirSync(claude);
	const timestamp = new Date(createdAt).toISOString();
	const rollout = [
		{ type: 'session_meta', payload: { cwd: codex, timestamp } },
		{ type: 'turn_context', payload: { model: 'gpt-6.1-terra', effort: 'high' } },
		{
			type: 'event_msg',
			payload: {
				type: 'token_count',
				info: {
					last_token_usage: { input_tokens: 150_001 },
					total_token_usage: { input_tokens: 900_000 }
				}
			}
		}
	];
	writeTranscript(codex, '00000000', rollout);
	writeTranscript(claude, '00000001', [
		{ cwd: claude, timestamp, type: 'user' },
		{
			type: 'assistant',
			message: {
				model: 'claude-opus-5-5',
				usage: {
					input_tokens: 20,
					cache_read_input_tokens: 150_000,
					cache_creation_input_tokens: 40
				}
			}
		}
	]);
	const panes = [codex, claude].map((cwd) => ({ ...pane, cwd }));
	expect(await sampleTrackerContexts(panes, [root], signal)).toMatchObject([
		{ contextTokens: 150_001, model: 'gpt-6.1-terra', effort: 'high' },
		{ contextTokens: 150_060, model: 'claude-opus-5-5' }
	]);
	writeTranscript(codex, '00000002', rollout);
	expect((await sampleTrackerContexts(panes, [root], signal))[0].contextTokens).toBeUndefined();
}

function writeTranscript(directory: string, prefix: string, rows: unknown[]) {
	const file = join(directory, `${prefix}-0000-0000-0000-000000000000.jsonl`);
	writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
	utimesSync(file, new Date(createdAt), new Date(createdAt));
}

test('requests a handoff once and closes only the idle owned attempt after its note', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'watchdog-context-handoff',
		async () => {
			await proveHandoff(true);
			await proveHandoff(false);
		}
	));

const codexRun = { cli: 'codex', model: 'gpt-6.2-sol', effort: 'high' } as const;

async function proveHandoff(sampled: boolean) {
	let now = createdAt + 11 * minute;
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, host, { now: () => now });
		seedHandoffItem(store, itemId, 'gpt-6.1-terra:medium');
		const attempt = seedHandoffRun(store, { ...codexRun, itemId, tmux: pane.name, createdAt });
		const repo = new TrackerItemReadRepository(store.database);
		const scan = (activity: number): WatchdogScan & { canRelaunch: boolean } => ({
			host,
			now,
			canRelaunch: true,
			items: [watchdogItem(repo.getStored(itemId))],
			runs: [
				{ id: 9, itemId, tmux: pane.name, state: 'running', cli: 'codex', startedAt: createdAt }
			],
			panes: [{ ...pane, activity, contextTokens: sampled ? 150_001 : undefined }]
		});
		const nudge = vi.fn(async () => true);
		const close = vi.fn(
			async (arg: { stillComplete: () => boolean; attempt?: string }) =>
				arg.attempt === attempt && arg.stillComplete()
		);
		const driver = { ...trackerWatchdogPort({ transcriptRoots: [] }, host), nudge, close };
		await trackerContextHandoffs(store, driver, scan(now), signal);
		await trackerContextHandoffs(store, driver, scan(createdAt), signal);
		await trackerContextHandoffs(store, driver, scan(createdAt), signal);
		expect(nudge).not.toHaveBeenCalled();
		store.appendLocal({ itemId, fields: { schedule_off: 0, needs_daniel: 0 } });
		await trackerContextHandoffs(store, driver, scan(createdAt), signal);
		expect(nudge).toHaveBeenCalledTimes(Number(sampled));
		expect(close).not.toHaveBeenCalled();
		store.appendLocal({
			itemId,
			fields: {
				'note+': sampled
					? 'stopped: watchdog context handoff; resume from: fixture worktree, feat/fixture, tests pending'
					: 'stopped: watchdog context handoff (~150k); resume from: fixture worktree, feat/fixture, tests pending'
			}
		});
		now += 11 * minute;
		await trackerContextHandoffs(store, driver, scan(now), signal);
		expect(close).not.toHaveBeenCalled();
		await trackerContextHandoffs(store, driver, scan(now - 11 * minute), signal);
		expect(close).toHaveBeenCalledOnce();
		expect(readWatchdogAlerts(store)[`${itemId}:context`].reason).toContain('closed the idle pane');
		await proveContinuation(store, repo, { now, itemId, tmux: pane.name, createdAt });
	} finally {
		db.close();
	}
}

// Runs 490-507 of 2fchm0 on dcnuc3: a managed-launch host with no watchdog block, a Claude
// session that wrote its own handoff note and sat idle while its run stayed running.
test('a managed-launch host settles a self-written Claude handoff and relaunches the same model', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'watchdog-managed-host-handoff',
		() => proveManagedHostHandoff({ itemId, host: 'dcnuc3', createdAt, pane })
	));

test('transcriptFiles skips date-partitioned rollout directories older than minDateMs', () =>
	withTempDir('hnt-watch-prune-', async (root) => {
		const oldDay = join(root, '2026', '11', '01');
		const freshDay = join(root, '2027', '01', '15');
		mkdirSync(oldDay, { recursive: true });
		mkdirSync(freshDay, { recursive: true });
		const oldFile = join(oldDay, '00000000-0000-0000-0000-000000000001.jsonl');
		const freshFile = join(freshDay, '00000000-0000-0000-0000-000000000002.jsonl');
		writeFileSync(oldFile, '{}\n');
		writeFileSync(freshFile, '{}\n');
		const found: string[] = [];
		for await (const file of transcriptFiles(root, 0, Date.UTC(2027, 0, 14))) found.push(file);
		expect(found).toEqual([freshFile]);
	}));
