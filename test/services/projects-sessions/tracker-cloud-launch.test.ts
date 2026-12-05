import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { loadTrackerNodeConfig } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { trackerNodeRuntime } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const baseNow = Date.parse('2026-12-05T18:00:00Z');

function cloudRuntime(
	root: string,
	repo: string,
	{
		claudeScript,
		cloudConfig = { enabled: true, maxConcurrent: 5, haikuMaxConcurrent: 5 },
		now = () => baseNow
	}: {
		claudeScript: string;
		cloudConfig?: Record<string, unknown>;
		now?: () => number;
	}
) {
	const bindings = managedFixtureBindings(root);
	const claude = join(root, 'claude-cloud-mock');
	writeFileSync(claude, `#!${process.execPath}\n${claudeScript}`, { mode: 0o700 });
	chmodSync(claude, 0o700);
	const syncSecretFile = join(root, 'secret');
	writeFileSync(syncSecretFile, 'synthetic-cloud-wire-key', { mode: 0o600 });
	const configPath = join(root, 'node.json');
	writeFileSync(
		configPath,
		JSON.stringify({
			version: 1,
			autolaunch: { enabled: true },
			node,
			role: 'hub',
			apiPort: 49291,
			syncPort: 49292,
			database: join(root, 'tracker.db'),
			legacyFenceFile: join(root, 'fence'),
			syncSecretFile,
			hostEffects: {
				mode: 'active',
				checkpoint: 'fixture',
				launch: {
					maxConcurrent: 20,
					managed: {
						...bindings.config,
						native: { ...bindings.config.native, claude }
					},
					cloud: cloudConfig,
					repositories: { Harness: { repo, platform: 'linux' } }
				}
			}
		}),
		{ mode: 0o600 }
	);
	const database = new DatabaseSync(':memory:');
	const options = trackerNodeRuntime(loadTrackerNodeConfig(configPath));
	const runtime = new TrackerNativeRuntimeService(database, {
		...options,
		now,
		automaticEnabled: () => true
	});
	return { database, runtime, bindings, claude };
}

async function launchItem(runtime: TrackerNativeRuntimeService, id: string, computer = 'claude-cloud') {
	const res = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/items/${id}/launch`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ computer })
		})
	);
	expect(res.status).toBe(200);
}

const mockCloudSuccessProgram = `
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const logFile = path.join(${JSON.stringify('__LOG_DIR__')}, 'cloud-invocations.ndjson');
const rl = readline.createInterface({ input: process.stdin });
let userPrompt = null;
rl.on('line', (line) => {
	if (!line.trim()) return;
	const msg = JSON.parse(line);
	if (msg.type === 'user') {
		userPrompt = msg.message?.content ?? null;
		fs.appendFileSync(logFile, JSON.stringify({ argv, cwd: process.cwd(), prompt: userPrompt }) + '\\n');
		const sessionId = 'session_01CloudMock001';
		const viewUrl = 'https://claude.ai/code/' + sessionId;
		process.stdout.write(JSON.stringify({
			type: 'system',
			subtype: 'init',
			session_id: sessionId,
			cloud_session: { id: sessionId, view_url: viewUrl }
		}) + '\\n');
		setTimeout(() => {
			process.stdout.write(JSON.stringify({
				type: 'result',
				subtype: 'success',
				is_error: false,
				session_id: sessionId,
				total_cost_usd: 0.03,
				usage: { input_tokens: 400, output_tokens: 120, cache_read_input_tokens: 50, cache_creation_input_tokens: 25 },
				result: 'Implemented the docs update.\\nTRACKER_STATUS: done\\nTRACKER_SUMMARY: Updated docs and ran focused unit checks.'
			}) + '\\n');
			process.exit(0);
		}, 120);
	}
});
`;

test(
	'launches claude --cloud non-interactively, records cloud session id/URL, polls result to done and saves summary note',
	{ timeout: 15_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Initial commit');
			const script = mockCloudSuccessProgram.replace('__LOG_DIR__', root);
			const { database, runtime } = cloudRuntime(root, root, { claudeScript: script });
			try {
				const id = 'cloud00001';
				runtime.store.appendLocal({
					itemId: id,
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
				await launchItem(runtime, id, 'cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				const runsAfterStart = runtime.items.handle(
					new Request(`http://tracker-fixture.invalid/runs?item=${id}`)
				);
				const startedRows = (await (await runsAfterStart).json()) as Array<Record<string, unknown>>;
				expect(startedRows).toHaveLength(1);
				expect(startedRows[0]).toMatchObject({
					item_id: id,
					cli: 'claude',
					model: 'claude-haiku-5-5',
					launch_target: 'claude-cloud',
					cloud_session_id: 'session_01CloudMock001',
					cloud_url: 'https://claude.ai/code/session_01CloudMock001'
				});
				const calls = readFileSync(join(root, 'cloud-invocations.ndjson'), 'utf8')
					.trim()
					.split('\n')
					.map((line) => JSON.parse(line));
				expect(calls[0].cwd).toBe(root);
				expect(calls[0].argv).toContain('--cloud');
				expect(calls[0].argv).toContain('--input-format');
				expect(calls[0].argv).toContain('stream-json');
				expect(calls[0].argv).toContain('--output-format');
				expect(calls[0].argv).toContain('--model');
				expect(calls[0].argv).toContain('claude-haiku-5-5');
				expect(calls[0].argv).not.toContain('--dangerously-skip-permissions');
				expect(calls[0].prompt).toContain('Update the cloud runner docs.');
				// Wait for the mocked cloud session to emit result, then poll on the next scheduler tick.
				await new Promise((resolve) => setTimeout(resolve, 250));
				await runtime.scheduler!.tick(new AbortController().signal);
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
					cost_usd: 0.03,
					input_tokens: 400,
					output_tokens: 120
				});
				expect(
					detail.notes_log.some((n) => n.text.includes('Updated docs and ran focused unit checks.'))
				).toBe(true);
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
			const script = `
const readline = require('node:readline');
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const cloudIndex = argv.indexOf('--cloud');
const attachId = cloudIndex >= 0 && argv[cloudIndex + 1] && !argv[cloudIndex + 1].startsWith('-') ? argv[cloudIndex + 1] : null;
if (attachId) {
	process.stdout.write(JSON.stringify({
		type: 'result',
		subtype: 'success',
		is_error: false,
		session_id: attachId,
		result: 'Need API schema clarification.\\nTRACKER_STATUS: blocked\\nTRACKER_REASON: Missing schema confirmation\\nTRACKER_ALERT: Cloud session needs schema confirmation\\nTRACKER_SUMMARY: Blocked on missing schema confirmation.'
	}) + '\\n');
	process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
	if (!line.trim()) return;
	const sessionId = 'session_01Reconnect002';
	process.stdout.write(JSON.stringify({
		type: 'system',
		subtype: 'init',
		session_id: sessionId,
		cloud_session: { id: sessionId, view_url: 'https://claude.ai/code/' + sessionId }
	}) + '\\n');
	// Simulate local stream disconnecting before result arrives.
	setTimeout(() => process.exit(0), 30);
});
`;
			const { database, runtime } = cloudRuntime(root, root, { claudeScript: script });
			try {
				const id = 'cloud00002';
				runtime.store.appendLocal({
					itemId: id,
					fields: {
						title: 'Check schema in cloud',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						model: 'claude-haiku-5-5'
					}
				});
				await launchItem(runtime, id, 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				await new Promise((resolve) => setTimeout(resolve, 100));
				await runtime.scheduler!.tick(new AbortController().signal);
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
			} finally {
				database.close();
			}
		})
);

test(
	'enforces configurable cloud Haiku cap, Claude quota guard, and cloud eligibility for placement and admission',
	{ timeout: 15_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Initial commit');
			const script = `
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const sessionId = 'session_01CapTest_' + Math.random().toString(16).slice(2, 8);
process.stdout.write(JSON.stringify({
	type: 'system',
	subtype: 'init',
	session_id: sessionId,
	cloud_session: { id: sessionId, view_url: 'https://claude.ai/code/' + sessionId }
}) + '\\n');
setInterval(() => {}, 1000);
`;
			const { database, runtime } = cloudRuntime(root, root, {
				claudeScript: script,
				cloudConfig: { enabled: true, maxConcurrent: 2, haikuMaxConcurrent: 1 }
			});
			try {
				// 1. Ineligible item (mentions Slack / Credential Vault / iPhone) is held on claude-cloud.
				runtime.store.appendLocal({
					itemId: 'inelig0001',
					fields: {
						title: 'Send Slack message using Credential Vault',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						model: 'claude-haiku-5-5'
					}
				});
				await launchItem(runtime, 'inelig0001', 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				expect(runtime.scheduler!.runnerStatus().waiting.inelig0001).toMatch(/cloud/i);

				// 2. First Haiku cloud item starts and occupies the 1 Haiku cap.
				runtime.store.appendLocal({
					itemId: 'haiku00001',
					fields: {
						title: 'Add unit docs',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						cloud_eligible: 1,
						model: 'claude-haiku-5-5'
					}
				});
				await launchItem(runtime, 'haiku00001', 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				expect(
					database.prepare("SELECT state FROM runs WHERE item_id = 'haiku00001'").get()
				).toMatchObject({ state: 'running' });

				// 3. Second Haiku cloud item is held by the Haiku cap of 1.
				runtime.store.appendLocal({
					itemId: 'haiku00002',
					fields: {
						title: 'Add second unit docs',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						cloud_eligible: 1,
						model: 'claude-haiku-5-5'
					}
				});
				await launchItem(runtime, 'haiku00002', 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				expect(database.prepare("SELECT state FROM runs WHERE item_id = 'haiku00002'").get()).toBeUndefined();
				expect(runtime.scheduler!.runnerStatus().waiting.haiku00002).toMatch(/haiku|cloud/i);

				// 4. Claude quota guard blocks Sonnet cloud item too.
				runtime.store.writeMeta({ autolaunch_quota_claude: new Date(baseNow).toISOString() });
				runtime.store.appendLocal({
					itemId: 'sonnet0001',
					fields: {
						title: 'Refactor cloud parser',
						kind: 'task',
						status: 'open',
						project: 'Harness',
						computer: 'claude-cloud',
						cloud_eligible: 1,
						model: 'claude-sonnet-5-5'
					}
				});
				await launchItem(runtime, 'sonnet0001', 'claude-cloud');
				await runtime.scheduler!.tick(new AbortController().signal);
				expect(runtime.scheduler!.runnerStatus().waiting.sonnet0001).toMatch(/claude quota/i);

				// 5. Auto-placement selects claude-cloud only when marked cloud_eligible and capacity/quota allow.
				runtime.store.writeMeta({ autolaunch_quota_claude: '' });
				const { trackerLaunchPlacement } = await import(
					'../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement'
				);
				const view = {
					machines: runtime.machines,
					now: () => baseNow,
					samples: () => [
						{
							node,
							at: new Date(baseNow).toISOString(),
							cpu_pct: 10,
							mem_free_mb: 16_000,
							runner: {
								enabled: true,
								automatic_enabled: true,
								last_tick_at: new Date(baseNow).toISOString(),
								last_error: null,
								capacity: {
									freeSlots: 10,
									projects: { harness: { freePct: 50, freeGB: 50 } },
									cloud: { enabled: true, freeSlots: 4, haikuFreeSlots: 4 }
								}
							}
						}
					]
				};
				expect(
					trackerLaunchPlacement(
						{
							title: 'Document cloud workflow',
							project: 'Harness',
							cloud_eligible: true,
							model: 'claude-haiku-5-5'
						} as never,
						view as never
					)?.node
				).toBe('claude-cloud');
				expect(
					trackerLaunchPlacement(
						{
							title: 'Document cloud workflow',
							project: 'Harness',
							cloud_eligible: false,
							model: 'claude-haiku-5-5'
						} as never,
						view as never
					)?.node
				).not.toBe('claude-cloud');
			} finally {
				await runtime.scheduler?.stop('haiku00001', AbortSignal.timeout(3000)).catch(() => {});
				database.close();
			}
		})
);
