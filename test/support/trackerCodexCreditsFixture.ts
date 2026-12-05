import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { watchCodexRateLimits } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCodexRateLimits';
import { quotaClock, quotaHost } from './trackerQuotaPauseFixture';
import { withTempDir } from './temporary';

export const terra = 'gpt-6.1-terra';
export const sol = 'gpt-6.2-sol';
export const allowanceEnd = '2026-11-25T18:00:00.000Z';
export const allowance = { provider: 'codex', model: terra, until: allowanceEnd, floor: 1000 };

/**
 * Mock mode: a synthetic launcher whose only Codex reading is the local cache file the Mac app
 * writes, under a temporary HOME. Nothing calls Codex and nothing can spend credits.
 */
export function withCreditsHost(
	use: (
		host: ReturnType<typeof quotaHost> & { read(balance: string, used?: number): Promise<void> }
	) => Promise<void>
) {
	return withTempDir('hnt-credits-', async (root) => {
		vi.stubEnv('HOME', root);
		const host = quotaHost(root);
		const directory = join(root, '.cache', 'harness', 'tracker-quota');
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		const read = async (creditsBalance: string, usedPercent = 100) => {
			const at = host.clock.now;
			writeFileSync(
				join(directory, 'codex-rate-limits.json'),
				JSON.stringify({ at, usedPercent, creditsBalance, resetsAt: null }),
				{ mode: 0o600 }
			);
			await watchCodexRateLimits(host.runtime.store, { now: at });
		};
		host.clock.now = quotaClock;
		try {
			await use({ ...host, read });
		} finally {
			host.database.close();
			vi.unstubAllEnvs();
		}
	});
}

/** An item whose model Daniel or Chief of Staff named with --model. */
export const named = (model: string) => ({
	model: `${model}:medium`,
	explicit_model: `${model}:medium`
});

export function startedRuns(database: DatabaseSync) {
	return database
		.prepare("SELECT item_id, cli, model FROM runs WHERE state = 'running' ORDER BY item_id")
		.all()
		.map((row) => ({ ...row }));
}

export function seedRunningRun(host: ReturnType<typeof quotaHost>, model: string) {
	const started = host.clock.now - 60_000;
	host.runtime.store.appendLocal({
		itemId: 'running001',
		fields: { title: 'Active Codex task', status: 'in_progress', auto: 'tok-1' }
	});
	host.database
		.prepare(
			`INSERT INTO runs (id, item_id, cli, model, rung, effort, state, attempt, queued_at, started_at, auto_token, tmux, session_id)
			VALUES (1, 'running001', 'codex', ?, 'terra', 'medium', 'running', 1, ?, ?, 'tok-1', 'auto-runnin-r1', ?)`
		)
		.run(model, started, started, 'a'.repeat(64));
}

export function runningScan(host: ReturnType<typeof quotaHost>) {
	const now = host.clock.now;
	const pane = {
		key: 'runner:auto-runnin-r1:0.0',
		name: 'auto-runnin-r1',
		live: true,
		ready: true,
		readable: true,
		attached: false,
		runnerSocket: true,
		currentCommand: 'codex',
		x: 2,
		y: 2,
		createdAt: now - 60_000,
		activity: now - 5_000,
		contextTokens: 20_000,
		screen: 'working\n\n› \n\n80% context left'
	};
	return {
		host: host.runtime.store.node,
		now,
		panes: [pane],
		items: [{ id: 'running001', status: 'in_progress' as const, title: 'Active Codex task' }],
		runs: [
			{
				id: 1,
				itemId: 'running001',
				cli: 'codex' as const,
				state: 'running' as const,
				tmux: 'auto-runnin-r1',
				startedAt: now - 60_000
			}
		],
		canRelaunch: true
	};
}
