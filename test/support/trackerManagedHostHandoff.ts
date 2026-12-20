import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerContextHandoffs } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import { configuredHostWatchdog } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { watchdogItem } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerWatchdogPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import type { TrackerHostEffects } from '../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type {
	WatchdogPane,
	WatchdogScan
} from '../../src/services/projects-sessions/WatchdogPaneService.types';
import { seedHandoffItem, seedHandoffRun } from './trackerContextContinuation';

const minute = 60_000;
const rule = '─'.repeat(40);
/** An idle Claude Code composer, as captured from a managed dcnuc3 pane. */
const claudeIdle = ['⏺ Saved the checkpoint.', '', rule, '❯ ', rule, '  ⏵⏵ bypass permissions on'];
// Never run: a fixture tmux path that the port accepts.
const managedTmux = '/bin/sh';

/** dcnuc3: a managed launcher whose configuration has no watchdog block. */
const managedHost: Pick<TrackerHostEffects, 'launch' | 'watchdog'> = {
	launch: {
		repositories: {},
		managed: {
			tmux: managedTmux,
			stateDirectory: '/nonexistent',
			trackerBinDirectory: '/nonexistent'
		}
	}
};

export async function proveManagedHostHandoff({
	itemId,
	host,
	createdAt,
	pane
}: {
	itemId: string;
	host: string;
	createdAt: number;
	pane: WatchdogPane;
}) {
	let now = createdAt + 30 * minute;
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, host, { now: () => now });
		const runtime = { store, now: () => now, role: 'spoke' } as unknown as Parameters<
			typeof configuredHostWatchdog
		>[0];
		// Without a watchdog nothing below runs on the host, so the pane idles until CoS acts.
		expect(configuredHostWatchdog(runtime, managedHost)).toBeDefined();
		seedHandoffItem(store, itemId, 'claude-opus-5-5:medium');
		store.appendLocal({ itemId, fields: { schedule_off: 0, needs_daniel: 0 } });
		const run = { itemId, tmux: pane.name, createdAt, cli: 'claude' as const };
		const token = seedHandoffRun(store, { ...run, model: 'claude-opus-5-5', effort: 'medium' });
		const repo = new TrackerItemReadRepository(store.database);
		const scan = (): WatchdogScan & { canRelaunch: boolean } =>
			handoffScan({ host, now, createdAt, pane, item: repo.getStored(itemId) });
		const { driver, nudge, close } = handoffDriver(host, token);
		await trackerContextHandoffs(store, driver, scan(), new AbortController().signal);
		expect(close).not.toHaveBeenCalled();
		store.appendLocal({
			itemId,
			fields: {
				'note+':
					'stopped: watchdog context handoff; resume from: fixture worktree, fix/fixture, checks pending'
			}
		});
		now += 11 * minute;
		await trackerContextHandoffs(store, driver, scan(), new AbortController().signal);
		expect(nudge).toHaveBeenCalledWith(
			expect.objectContaining({ cli: 'claude', message: '/clear' }),
			expect.any(AbortSignal)
		);
		expect(close).not.toHaveBeenCalled();
	} finally {
		db.close();
	}
}

function handoffScan(input: {
	host: string;
	now: number;
	createdAt: number;
	pane: WatchdogPane;
	item: ReturnType<TrackerItemReadRepository['getStored']>;
}): WatchdogScan & { canRelaunch: boolean } {
	const { host, now, createdAt, pane, item } = input;
	const idle = { ...pane, currentCommand: 'claude', screen: claudeIdle.join('\n'), y: 3 };
	return {
		host,
		now,
		canRelaunch: true,
		items: [watchdogItem(item)],
		runs: [
			{
				id: 9,
				itemId: item.id,
				tmux: pane.name,
				state: 'running',
				cli: 'claude',
				startedAt: createdAt
			}
		],
		panes: [idle]
	};
}

function handoffDriver(host: string, token: string) {
	const nudge = vi.fn(async () => true);
	const close = vi.fn(
		async (input: { stillComplete: () => boolean; attempt?: string }) =>
			input.attempt === token && input.stillComplete()
	);
	return {
		driver: { ...trackerWatchdogPort({ tmux: managedTmux }, host), nudge, close },
		nudge,
		close
	};
}
