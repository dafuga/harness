import { chmodSync, existsSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNodeService } from '../../src/services/projects-sessions/TrackerNodeService';
import type { TrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';

const LOCK_SUFFIX = '.supervisor-lock.sqlite';

function makeConfig(): { dir: string; config: TrackerNodeConfig } {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), 'tracker-node-')));
	const config = {
		version: 1,
		role: 'hub',
		node: 'n1',
		database: dir + '/tracker.sqlite',
		apiPort: 40111,
		syncPort: 40112,
		legacyFenceFile: dir + '/missing-fence.json',
		syncSecretFile: dir + '/secret'
	} as TrackerNodeConfig;
	return { dir, config };
}

function fence(database: string, overrides: Record<string, unknown> = {}) {
	return {
		version: 1,
		checkpoint: 'cp1',
		legacyAutostart: 'disabled',
		node: 'n1',
		role: 'hub',
		database,
		apiPort: 40111,
		syncPort: 40112,
		...overrides
	};
}

function writeWithMode(path: string, text: string, mode: number): void {
	writeFileSync(path, text, { mode });
	chmodSync(path, mode);
}

async function startError(config: TrackerNodeConfig): Promise<unknown> {
	return new TrackerNodeService().start(config).then(
		() => undefined,
		(error: unknown) => error
	);
}

test('start rejects when the legacy fence file does not exist', async () => {
	const { dir, config } = makeConfig();
	await expect(new TrackerNodeService().start(config)).rejects.toThrow(/ENOENT/);
	expect(existsSync(dir + '/tracker.sqlite' + LOCK_SUFFIX)).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-node',
			symbol: 'TrackerNodeService.start',
			state: 'rejects-a-missing-fence-file',
			evidence: 'examples-cases',
			file: 'rejects-a-missing-fence-file.json'
		},
		[
			{
				name: 'missing legacy fence file is rejected',
				input: { node: 'n1', role: 'hub', legacyFenceFile: 'missing-fence.json' },
				error: 'ENOENT'
			}
		]
	);
});

test('start rejects a fence written for another node or role', async () => {
	const { dir, config } = makeConfig();
	const path = dir + '/fence.json';
	config.legacyFenceFile = path;
	const message = 'Tracker legacy fence does not cover this node';
	writeWithMode(path, JSON.stringify(fence(config.database, { node: 'other-node' })), 0o600);
	await expect(new TrackerNodeService().start(config)).rejects.toThrow(message);
	writeWithMode(path, JSON.stringify(fence(config.database, { role: 'spoke' })), 0o600);
	await expect(new TrackerNodeService().start(config)).rejects.toThrow(message);
	expect(existsSync(config.database + LOCK_SUFFIX)).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-node',
			symbol: 'TrackerNodeService.start',
			state: 'rejects-a-fence-that-does-not-cover-the-node',
			evidence: 'examples-cases',
			file: 'rejects-a-fence-that-does-not-cover-the-node.json'
		},
		[
			{
				name: 'fence for another node is rejected',
				input: { node: 'n1', fenceNode: 'other-node' },
				error: message
			},
			{
				name: 'fence for another role is rejected',
				input: { node: 'n1', role: 'hub', fenceRole: 'spoke' },
				error: message
			}
		]
	);
});

test('start rejects a fence that fails its schema', async () => {
	const { dir, config } = makeConfig();
	const path = dir + '/fence.json';
	config.legacyFenceFile = path;
	const text = JSON.stringify(fence(config.database, { legacyAutostart: 'enabled' }));
	writeWithMode(path, text, 0o600);
	const schemaError = await startError(config);
	expect((schemaError as Error).name).toBe('ZodError');
	writeWithMode(path, text, 0o644);
	const permissionMessage = 'Tracker needs a private file owned by the service user';
	await expect(new TrackerNodeService().start(config)).rejects.toThrow(permissionMessage);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-node',
			symbol: 'TrackerNodeService.start',
			state: 'rejects-a-malformed-fence',
			evidence: 'examples-cases',
			file: 'rejects-a-malformed-fence.json'
		},
		[
			{
				name: 'fence with legacyAutostart enabled fails the schema',
				input: { legacyAutostart: 'enabled', mode: '0600' },
				error: 'ZodError'
			},
			{
				name: 'valid fence readable by other users is rejected',
				input: { legacyAutostart: 'disabled', mode: '0644' },
				error: permissionMessage
			}
		]
	);
});

test('start rejects an existing database file that other users can read', async () => {
	const { dir, config } = makeConfig();
	const path = dir + '/fence.json';
	config.legacyFenceFile = path;
	writeWithMode(path, JSON.stringify(fence(config.database)), 0o600);
	writeWithMode(config.database, '', 0o644);
	const message = 'Tracker database needs a canonical private file';
	await expect(new TrackerNodeService().start(config)).rejects.toThrow(message);
	const error = await startError(config);
	expect(error).toBeInstanceOf(TypeError);
	expect(existsSync(config.database + LOCK_SUFFIX)).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-node',
			symbol: 'TrackerNodeService.start',
			state: 'rejects-a-database-that-is-not-a-private-file',
			evidence: 'examples-cases',
			file: 'rejects-a-database-that-is-not-a-private-file.json'
		},
		[
			{
				name: 'database readable by other users is rejected',
				input: { database: 'tracker.sqlite', mode: '0644' },
				error: message
			}
		]
	);
});
