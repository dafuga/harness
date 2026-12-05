import { chmodSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { expect } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { loadTrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { trackerNodeRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import { managedFixtureBindings } from './trackerManagedProcessFixture';

export const cloudTestNode = 'daniel-primary-mbp';
export const cloudBaseNow = Date.parse('2026-12-05T18:00:00Z');

function nodeConfigJson({
	root,
	repo,
	claude,
	syncSecretFile,
	cloudConfig
}: {
	root: string;
	repo: string;
	claude: string;
	syncSecretFile: string;
	cloudConfig: Record<string, unknown>;
}) {
	const bindings = managedFixtureBindings(root);
	return JSON.stringify({
		version: 1,
		autolaunch: { enabled: true },
		node: cloudTestNode,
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
				managed: { ...bindings.config, native: { ...bindings.config.native, claude } },
				cloud: cloudConfig,
				repositories: { Harness: { repo, platform: 'linux' } }
			}
		}
	});
}

export function cloudRuntime(
	root: string,
	repo: string,
	{
		claudeScript,
		cloudConfig = { enabled: true, maxConcurrent: 5, haikuMaxConcurrent: 5 },
		now = () => cloudBaseNow
	}: {
		claudeScript: string;
		cloudConfig?: Record<string, unknown>;
		now?: () => number;
	}
) {
	const claude = join(root, 'claude-cloud-mock');
	writeFileSync(claude, `#!${process.execPath}\n${claudeScript}`, { mode: 0o700 });
	chmodSync(claude, 0o700);
	const syncSecretFile = join(root, 'secret');
	writeFileSync(syncSecretFile, 'synthetic-cloud-wire-key', { mode: 0o600 });
	const configPath = join(root, 'node.json');
	writeFileSync(configPath, nodeConfigJson({ root, repo, claude, syncSecretFile, cloudConfig }), {
		mode: 0o600
	});
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		...trackerNodeRuntime(loadTrackerNodeConfig(configPath)),
		now,
		automaticEnabled: () => true
	});
	return { database, runtime, claude };
}

export async function launchCloudItem(
	runtime: TrackerNativeRuntimeService,
	id: string,
	computer = 'claude-cloud'
) {
	const res = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/items/${id}/launch`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ computer })
		})
	);
	expect(res.status).toBe(200);
}

export function mockCloudSuccessScript(logDir: string): string {
	return `
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const logFile = path.join(${JSON.stringify(logDir)}, 'cloud-invocations.ndjson');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
	if (!line.trim()) return;
	const msg = JSON.parse(line);
	if (msg.type !== 'user') return;
	fs.appendFileSync(logFile, JSON.stringify({ argv, cwd: process.cwd(), prompt: msg.message?.content ?? null }) + '\\n');
	const sessionId = 'session_01CloudMock001';
	process.stdout.write(JSON.stringify({
		type: 'system', subtype: 'init', session_id: sessionId,
		cloud_session: { id: sessionId, view_url: 'https://claude.ai/code/' + sessionId }
	}) + '\\n');
	setTimeout(() => {
		process.stdout.write(JSON.stringify({
			type: 'result', subtype: 'success', is_error: false, session_id: sessionId, total_cost_usd: 0.03,
			usage: { input_tokens: 400, output_tokens: 120, cache_read_input_tokens: 50, cache_creation_input_tokens: 25 },
			result: 'Implemented the docs update.\\nTRACKER_STATUS: done\\nTRACKER_SUMMARY: Updated docs and ran focused unit checks.'
		}) + '\\n');
		process.exit(0);
	}, 120);
});
`;
}

export const mockCloudReconnectScript = `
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
		type: 'result', subtype: 'success', is_error: false, session_id: attachId,
		result: 'Need API schema clarification.\\nTRACKER_STATUS: blocked\\nTRACKER_REASON: Missing schema confirmation\\nTRACKER_ALERT: Cloud session needs schema confirmation\\nTRACKER_SUMMARY: Blocked on missing schema confirmation.'
	}) + '\\n');
	process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
	if (!line.trim()) return;
	const sessionId = 'session_01Reconnect002';
	process.stdout.write(JSON.stringify({
		type: 'system', subtype: 'init', session_id: sessionId,
		cloud_session: { id: sessionId, view_url: 'https://claude.ai/code/' + sessionId }
	}) + '\\n');
	setTimeout(() => process.exit(0), 30);
});
`;

export const mockCloudLongRunScript = `
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const sessionId = 'session_01CapTest_' + Math.random().toString(16).slice(2, 8);
process.stdout.write(JSON.stringify({
	type: 'system', subtype: 'init', session_id: sessionId,
	cloud_session: { id: sessionId, view_url: 'https://claude.ai/code/' + sessionId }
}) + '\\n');
setInterval(() => {}, 1000);
`;
