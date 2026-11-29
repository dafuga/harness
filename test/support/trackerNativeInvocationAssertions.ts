import { renameSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import type { TrackerRunReceipt } from '../../src/services/agents-providers/TrackerDispatcherService.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostRunner } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunner';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartRequest
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

export function verifyNativeInvocations(
	codex: { cwd: string },
	claude: { cwd: string },
	{ dockerWorktree, client }: { dockerWorktree: string; client: { node: string; apiPort: number } }
) {
	const { node } = client;
	expect(codex).toMatchObject({
		argv: [
			'--dangerously-bypass-approvals-and-sandbox',
			'-m',
			'gpt-6.2-sol',
			'-c',
			'model_reasoning_effort="high"',
			expect.stringContaining('def123abc4')
		],
		image: null,
		user: null,
		secret: false,
		client: { node, apiPort: client.apiPort },
		legacy: '/dev/null/tracker',
		guestAuthFile: null
	});
	expect(claude).toMatchObject({
		argv: [
			'--dangerously-skip-permissions',
			'--remote-control',
			'Harness: Fixture',
			'--session-id',
			expect.stringMatching(/^[a-f0-9-]{36}$/),
			'--settings',
			'{"availableModels":["opus","sonnet","haiku"]}',
			'--model',
			'claude-sonnet-4-6',
			'--effort',
			'high',
			expect.stringContaining('def123abc4')
		],
		image: null,
		user: spawnSync('/usr/bin/id', ['-un'], { encoding: 'utf8' }).stdout.trim(),
		secret: false,
		client: { node, apiPort: client.apiPort },
		legacy: '/dev/null/tracker',
		guestAuthFile: null
	});
	expect(codex.cwd).not.toBe(dockerWorktree);
	expect(claude.cwd).not.toBe(codex.cwd);
}

export async function verifyIsolatedInspection(
	launcher: TrackerHostLaunchPort,
	tmux: string,
	[failed, healthy]: readonly [TrackerHostStartRequest, TrackerHostStartRequest]
) {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, failed.node);
	for (const { itemId } of [failed, healthy])
		store.appendLocal({ itemId, fields: { title: 'Fixture', status: 'open' } });
	const { runner } = trackerHostRunner(store, launcher, () => undefined);
	const lifetime = new AbortController().signal;
	const backup = tmux + '-fixture-original';
	renameSync(tmux, backup);
	try {
		writeFileSync(
			tmux,
			`#!/bin/sh
case "$*" in *show-environment*auto-${failed.itemId.slice(0, 6)}-r${failed.runId}*) kill -TERM "$$";; esac
exec "$0-fixture-original" "$@"
`,
			{ mode: 0o700 }
		);
		const runs = [failed, healthy].map(receiptForInspection);
		await expect(runner.refresh(lifetime, runs)).resolves.toBeUndefined();
		await expect(runner.observe(runs[0], failed.key, lifetime)).rejects.toThrow(
			'Tracker host command did not complete'
		);
		await expect(runner.observe(runs[1], healthy.key, lifetime)).resolves.toMatchObject({
			type: 'session',
			session: { key: healthy.key, state: 'exited' }
		});
	} finally {
		renameSync(backup, tmux);
		db.close();
	}
}

function receiptForInspection(input: TrackerHostStartRequest): TrackerRunReceipt {
	return {
		node: input.node,
		id: input.runId,
		item_id: input.itemId,
		auto_token: 'reserved-fixture',
		attempt: 1,
		launch_source: 'manual',
		state: 'queued',
		queued_at: input.queuedAt,
		dispatch_at: input.queuedAt,
		rung: 'sol',
		cli: 'codex',
		model: 'fixture',
		pinned: false,
		started_at: null,
		ended_at: null,
		eta_at: null,
		effort: null,
		escalated_from: null,
		kind: null,
		project: null,
		reason: null,
		outcome: null,
		failure_reason: null,
		revision: 1
	};
}
