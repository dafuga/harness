import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import {
	cloudRuntime,
	launchCloudItem,
	mockCloudReconnectScript,
	mockCloudSuccessScript
} from '../../support/trackerCloudLaunchFixture';
import { withTempRepo } from '../../support/temporary';

async function assertStartedCloudRun(
	runtime: TrackerNativeRuntimeService,
	id: string,
	root: string
) {
	const res = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/runs?item=${id}`)
	);
	const rows = (await res.json()) as Array<Record<string, unknown>>;
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({
		item_id: id,
		cli: 'claude',
		model: 'claude-haiku-5-5',
		launch_target: 'claude-cloud',
		cloud_session_id: 'session_01CloudMock001',
		cloud_url: 'https://claude.ai/code/session_01CloudMock001?from=cli&m=0'
	});
	const calls = readFileSync(join(root, 'cloud-invocations.ndjson'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	expect(realpathSync(calls[0].cwd)).toBe(realpathSync(root));
	expect(calls[0].isTTY).toBe(true);
	expect(calls[0].argv).toEqual(expect.arrayContaining(['--cloud', '--model', 'claude-haiku-5-5']));
	expect(calls[0].argv).not.toContain('--dangerously-skip-permissions');
	expect(calls[0].argv).not.toContain('--print');
	expect(calls[0].prompt).toContain('Update the cloud runner docs.');
}

async function assertCompletedCloudRun(runtime: TrackerNativeRuntimeService, id: string) {
	const detailRes = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/items/${id}`)
	);
	const detail = (await detailRes.json()) as {
		status: string;
		notes_log: Array<{ text: string }>;
		runs: Array<Record<string, unknown>>;
	};
	expect(detail.status).toBe('done');
	expect(detail.runs[0]).toMatchObject({
		state: 'finished',
		outcome: 'done',
		input_tokens: 400,
		output_tokens: 120
	});
	expect(
		detail.notes_log.some((n) => n.text.includes('Updated docs and ran focused unit checks.'))
	).toBe(true);
}

async function assertBlockedReconnect(runtime: TrackerNativeRuntimeService, id: string) {
	const detailRes = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/items/${id}`)
	);
	const detail = (await detailRes.json()) as {
		status: string;
		blocked_reason: string | null;
		notes_log: Array<{ text: string }>;
		runs: Array<Record<string, unknown>>;
	};
	expect(detail.status).toBe('blocked');
	expect(detail.blocked_reason).toContain('Missing schema confirmation');
	expect(detail.runs[0]).toMatchObject({ state: 'finished', outcome: 'blocked' });
	expect(
		detail.notes_log.some((n) => n.text.includes('Blocked on missing schema confirmation.'))
	).toBe(true);
	const alerts = JSON.parse(runtime.store.getMeta('watchdog_alerts') ?? '{}') as Record<
		string,
		{ reason: string }
	>;
	expect(
		Object.values(alerts).some((a) => a.reason.includes('Cloud session needs schema confirmation'))
	).toBe(true);
}

test(
	'launches claude --cloud non-interactively, records cloud session id/URL, polls result to done and saves summary note',
	{ timeout: 15_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Initial commit');
			const { database, runtime } = cloudRuntime(root, root, {
				claudeScript: mockCloudSuccessScript(root)
			});
			try {
				runtime.store.appendLocal({
					itemId: 'cloud00001',
					fields: {
						title: 'Add docs for cloud runner',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'cloud',
						model: 'claude-haiku-5-5',
						notes: 'Update the cloud runner docs.'
					}
				});
				await launchCloudItem(runtime, 'cloud00001', 'cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				await assertStartedCloudRun(runtime, 'cloud00001', root);
				await new Promise((resolve) => setTimeout(resolve, 250));
				await runtime.scheduler!.tick(new AbortController().signal);
				await assertCompletedCloudRun(runtime, 'cloud00001');
			} finally {
				database.close();
			}
		})
);

test(
	'polls disconnected cloud session via claude --cloud <id>, marks blocked/failed, and records alerts',
	{ timeout: 15_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Initial commit');
			const { database, runtime } = cloudRuntime(root, root, {
				claudeScript: mockCloudReconnectScript
			});
			try {
				runtime.store.appendLocal({
					itemId: 'cloud00002',
					fields: {
						title: 'Check schema in cloud',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						model: 'claude-haiku-5-5'
					}
				});
				await launchCloudItem(runtime, 'cloud00002', 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				await new Promise((resolve) => setTimeout(resolve, 100));
				await runtime.scheduler!.tick(new AbortController().signal);
				await assertBlockedReconnect(runtime, 'cloud00002');
			} finally {
				database.close();
			}
		})
);
