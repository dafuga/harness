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
const os = require('node:os');
const path = require('node:path');
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const stateFile = path.join(${JSON.stringify(logDir)}, 'cloud-poll-count.txt');
if (argv[0] === '--teleport') {
	const count = fs.existsSync(stateFile) ? Number(fs.readFileSync(stateFile, 'utf8')) + 1 : 1;
	fs.writeFileSync(stateFile, String(count));
	const slug = process.cwd().replace(/[^a-zA-Z0-9]/g, '-');
	const projDir = path.join(process.env.HOME || os.homedir(), '.claude', 'projects', slug);
	fs.mkdirSync(projDir, { recursive: true });
	const localId = 'mock-teleport-' + count + '-' + process.pid;
	const rows = [
		{ type: 'user', message: { role: 'user', content: 'Update the cloud runner docs.' } }
	];
	if (count >= 2) {
		rows.push({
			type: 'assistant',
			message: {
				role: 'assistant',
				stop_reason: 'end_turn',
				content: [{ type: 'text', text: 'Implemented the docs update.\\nTRACKER_STATUS: done\\nTRACKER_SUMMARY: Updated docs and ran focused unit checks.' }],
				usage: { input_tokens: 400, output_tokens: 120, cache_read_input_tokens: 50, cache_creation_input_tokens: 25 }
			}
		});
		rows.push({ type: 'system', subtype: 'stop_hook_summary', preventedContinuation: false });
	}
	rows.push({ type: 'user', message: { role: 'user', content: 'This session is being continued from another machine.' } });
	fs.writeFileSync(path.join(projDir, localId + '.jsonl'), rows.map((r) => JSON.stringify(r)).join('\\n') + '\\n');
	process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init', cwd: process.cwd(), session_id: localId }) + '\\n');
	setTimeout(() => process.exit(0), 200);
	return;
}
const logFile = path.join(${JSON.stringify(logDir)}, 'cloud-invocations.ndjson');
const cloudIndex = argv.indexOf('--cloud');
const prompt = cloudIndex >= 0 ? argv[cloudIndex + 1] : null;
fs.appendFileSync(logFile, JSON.stringify({ argv, cwd: process.cwd(), isTTY: Boolean(process.stdout.isTTY), prompt }) + '\\n');
const sessionId = 'session_01CloudMock001';
process.stdout.write('Created cloud session: Add docs for cloud runner\\n');
process.stdout.write('View: https://claude.ai/code/' + sessionId + '?from=cli&m=0\\n');
process.stdout.write('Resume with: claude --teleport ' + sessionId + '\\n');
process.exit(0);
`;
}

export const mockCloudReconnectScript = `
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
const tpIndex = argv.indexOf('--teleport');
const teleportId = tpIndex >= 0 ? argv[tpIndex + 1] : null;
if (teleportId) {
	process.stdout.write(JSON.stringify({
		type: 'result', subtype: 'success', is_error: false, session_id: teleportId,
		result: 'Need API schema clarification.\\nTRACKER_STATUS: blocked\\nTRACKER_REASON: Missing schema confirmation\\nTRACKER_ALERT: Cloud session needs schema confirmation\\nTRACKER_SUMMARY: Blocked on missing schema confirmation.'
	}) + '\\n');
	process.exit(0);
}
const sessionId = 'session_01Reconnect002';
process.stdout.write('Created cloud session: Check schema in cloud\\n');
process.stdout.write('View: https://claude.ai/code/' + sessionId + '\\n');
process.stdout.write('Resume with: claude --teleport ' + sessionId + '\\n');
process.exit(0);
`;

export const mockCloudLongRunScript = `
const argv = process.argv.slice(2);
if (argv[0] === 'auth' && argv[1] === 'status') {
	process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
	process.exit(0);
}
if (argv[0] === '--teleport') {
	process.exit(0);
}
const sessionId = 'session_01CapTest_' + Math.random().toString(16).slice(2, 8);
process.stdout.write('Created cloud session: Cap test\\n');
process.stdout.write('View: https://claude.ai/code/' + sessionId + '\\n');
process.stdout.write('Resume with: claude --teleport ' + sessionId + '\\n');
process.exit(0);
`;
