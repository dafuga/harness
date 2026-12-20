import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { configuredGmailWatchAdapters } from '../../../src/services/projects-sessions/tracker-node-service/configuredGmailWatchAdapters';
import type { TrackerNodeConfig } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';

function hubConfig(mode: 'active' | 'held' = 'active'): TrackerNodeConfig {
	return {
		node: 'daniel-primary-mbp',
		role: 'hub',
		database: '/tmp/tracker.sqlite',
		apiPort: 0,
		syncSecretFile: '/tmp/sync.key',
		hostEffects: { mode }
	} as unknown as TrackerNodeConfig;
}

function writeDriver(dir: string, name: string, token: string): string {
	const file = join(dir, name);
	writeFileSync(file, `#!/bin/sh\necho '${token}'\n`, { mode: 0o700 });
	chmodSync(file, 0o700);
	return file;
}

function writePrivateJson(dir: string, name: string, value: unknown): string {
	const file = join(dir, name);
	writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
	chmodSync(file, 0o600);
	return file;
}

it('configuredGmailWatchAdapters loads multiple read-only Gmail mailboxes and enforces hub guards', () => {
	const dir = mkdtempSync(join(tmpdir(), 'gmail-watch-bindings-'));
	try {
		const personalDriver = writeDriver(dir, 'personal.sh', 'ya29.personal');
		const greymassDriver = writeDriver(dir, 'greymass.sh', 'ya29.greymass');
		const adminDriver = writeDriver(dir, 'admin.sh', 'ya29.admin');
		const bindingsFile = writePrivateJson(dir, 'gmail-watch.json', {
			accounts: [
				{ account: 'daniel@example.com', label: 'personal', tokenDriver: personalDriver },
				{ account: 'daniel@greymass.com', label: 'greymass', tokenDriver: greymassDriver },
				{ account: 'admin@example.com', label: 'admin', tokenDriver: adminDriver }
			]
		});

		const adapters = configuredGmailWatchAdapters(hubConfig('active'), bindingsFile);
		expect(adapters.map((a) => ({ account: a.account, label: a.label }))).toEqual([
			{ account: 'daniel@example.com', label: 'personal' },
			{ account: 'daniel@greymass.com', label: 'greymass' },
			{ account: 'admin@example.com', label: 'admin' }
		]);

		expect(configuredGmailWatchAdapters(hubConfig('held'), bindingsFile)).toEqual([]);
		expect(
			configuredGmailWatchAdapters(
				{ ...hubConfig('active'), role: 'spoke' } as unknown as TrackerNodeConfig,
				bindingsFile
			)
		).toEqual([]);
		expect(configuredGmailWatchAdapters(hubConfig('active'), undefined)).toEqual([]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

it('configuredGmailWatchAdapters rejects duplicate account emails and duplicate labels', () => {
	const dir = mkdtempSync(join(tmpdir(), 'gmail-watch-dups-'));
	try {
		const driverA = writeDriver(dir, 'a.sh', 'ya29.a');
		const driverB = writeDriver(dir, 'b.sh', 'ya29.b');
		const dupAccount = writePrivateJson(dir, 'dup-account.json', {
			accounts: [
				{ account: 'daniel@example.com', label: 'personal', tokenDriver: driverA },
				{ account: 'DANIEL@example.com', label: 'other', tokenDriver: driverB }
			]
		});
		expect(() => configuredGmailWatchAdapters(hubConfig('active'), dupAccount)).toThrow(
			'Duplicate Gmail watch account'
		);

		const dupLabel = writePrivateJson(dir, 'dup-label.json', {
			accounts: [
				{ account: 'daniel@example.com', label: 'personal', tokenDriver: driverA },
				{ account: 'daniel@greymass.com', label: 'Personal', tokenDriver: driverB }
			]
		});
		expect(() => configuredGmailWatchAdapters(hubConfig('active'), dupLabel)).toThrow(
			'Duplicate Gmail watch label'
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
