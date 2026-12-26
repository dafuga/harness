import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import {
	closeHygieneBrowser,
	openHygieneBrowser
} from '../../../src/commands/projects-sessions/tracker-hygiene-command/hygieneBrowser';
import {
	beginResource,
	markResource,
	readResource
} from '../../../src/commands/projects-sessions/tracker-hygiene-command/hygieneLedger';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';
import { startStubCdpServer } from '../../support/trackerHygieneCdpStub';
import { findHygieneTmux, hygieneFixture } from '../../support/trackerHygieneFixture';

function startCliHolder(ledger: string) {
	return async (args: string[], input?: string): Promise<number> => {
		const child = spawn('bun', [resolve('src/cli/index.ts'), 'hygiene', ...args], {
			detached: true,
			env: { ...process.env, HARNESS_TRACKER_HYGIENE: ledger },
			stdio: [input === undefined ? 'ignore' : 'pipe', 'ignore', 'ignore']
		});
		child.stdin?.on('error', () => {});
		child.stdin?.end(input);
		await new Promise<void>((res, rej) => {
			child.once('spawn', res);
			child.once('error', rej);
		});
		child.unref();
		return child.pid!;
	};
}

function ledgerEntries(ledger: string) {
	return readdirSync(ledger, { withFileTypes: true })
		.filter((item) => item.isDirectory())
		.map((item) => join(ledger, item.name));
}

test('the run ledger owns its entries and closes admission when cleanup starts', () =>
	measureWorkload('command.projects-sessions-tracker-hygiene', 'private-ledger-lifecycle', () =>
		withTempDir('run-resource-ledger-', (root) => {
			const ledger = join(root, 'ledger');
			mkdirSync(ledger, { mode: 0o700 });
			vi.stubEnv('HARNESS_TRACKER_HYGIENE', ledger);
			try {
				const entry = beginResource({ kind: 'process' });
				expect(readResource(entry)).toEqual({ kind: 'process' });
				markResource(ledger, 'closing');
				expect(() => beginResource({ kind: 'process' })).toThrow('Tracker run is closing');
				expect(readFileSync(join(ledger, 'closing'), 'utf8')).toBe('');
				const unrelated = join(ledger, 'unrelated');
				symlinkSync(entry, unrelated);
				expect(() => readResource(unrelated)).toThrow('Invalid run resource receipt');
			} finally {
				vi.unstubAllEnvs();
			}
		})
	));

test('default hygiene browser passes hidden: true without newWindow so Chromium accepts it', async () => {
	await withTempDir('hygiene-browser-default-', async (root) => {
		const ledger = join(root, 'ledger');
		mkdirSync(ledger, { mode: 0o700 });
		vi.stubEnv('HARNESS_TRACKER_HYGIENE', ledger);
		const cdp = await startStubCdpServer();
		try {
			const opened = await openHygieneBrowser('tab', 'about:blank', cdp.origin);
			expect(opened.target).toMatch(/^[a-f0-9]{32}$/i);
			expect(cdp.createCalls).toEqual([
				{ url: `about:blank#harness-${opened.resource}`, hidden: true }
			]);
			expect(existsSync(join(ledger, opened.resource, 'ready'))).toBe(true);
		} finally {
			vi.unstubAllEnvs();
			await cdp.close();
		}
	});
});

test.each(['tab', 'window'] as const)(
	'persistent hygiene %s stays attached with blank marker until closed',
	async (kind) => {
		await withTempDir(`hygiene-browser-persist-${kind}-`, async (root) => {
			const ledger = join(root, 'ledger');
			mkdirSync(ledger, { mode: 0o700 });
			vi.stubEnv('HARNESS_TRACKER_HYGIENE', ledger);
			const cdp = await startStubCdpServer();
			try {
				const opened = await openHygieneBrowser(kind, 'about:blank', cdp.origin, {
					persistent: true,
					startHolder: startCliHolder(ledger)
				});
				const marker = `about:blank#harness-${opened.resource}`;
				expect(cdp.targets()).toEqual([{ targetId: opened.target, url: marker }]);
				const entry = join(ledger, opened.resource);
				const receipt = readResource(entry);
				expect(receipt.kind).toBe(kind);
				await closeHygieneBrowser(cdp.browserId, entry, opened.target, cdp.origin);
				expect(cdp.targets()).toEqual([]);
			} finally {
				vi.unstubAllEnvs();
				await cdp.close();
			}
		});
	}
);

test('hygiene browser cleans up ledger and target when creation or navigation fails', async () => {
	await withTempDir('hygiene-browser-fail-', async (root) => {
		const ledger = join(root, 'ledger');
		mkdirSync(ledger, { mode: 0o700 });
		vi.stubEnv('HARNESS_TRACKER_HYGIENE', ledger);
		const failCreateCdp = await startStubCdpServer({ failCreate: true });
		const failNavCdp = await startStubCdpServer({ failNavigate: true });
		try {
			await expect(
				openHygieneBrowser('tab', 'about:blank', failCreateCdp.origin)
			).rejects.toThrow();
			await expect(
				openHygieneBrowser('tab', 'https://example.test/', failNavCdp.origin, {
					persistent: true,
					startHolder: startCliHolder(ledger)
				})
			).rejects.toThrow();
			expect(failCreateCdp.targets()).toEqual([]);
			expect(failNavCdp.targets()).toEqual([]);
			const entries = ledgerEntries(ledger);
			expect(entries.length).toBe(2);
			for (const entry of entries) {
				expect(existsSync(join(entry, 'closed'))).toBe(true);
			}
		} finally {
			vi.unstubAllEnvs();
			await failCreateCdp.close();
			await failNavCdp.close();
		}
	});
});

test('hygiene CLI documents --persistent and rejects invalid flags on tab and window', () => {
	const cli = resolve('src/cli/index.ts');
	const help = spawnSync('bun', [cli, 'hygiene', '--help'], { encoding: 'utf8', timeout: 10_000 });
	expect(help.status).toBe(0);
	expect(help.stdout).toContain('tab [--persistent] [URL]');
	expect(help.stdout).toContain('window [--persistent] [URL]');

	const unknown = spawnSync('bun', [cli, 'hygiene', 'tab', '--unknown', 'about:blank'], {
		encoding: 'utf8',
		timeout: 10_000
	});
	expect(unknown.status).toBe(1);

	const duplicate = spawnSync(
		'bun',
		[cli, 'hygiene', 'tab', '--persistent', '--persistent', 'about:blank'],
		{ encoding: 'utf8', timeout: 10_000 }
	);
	expect(duplicate.status).toBe(1);
});

const hygieneTmux = findHygieneTmux();

test.skipIf(!hygieneTmux).each(['exit', 'stop'] as const)(
	'managed worker %s reaps unregistered detached child processes while preserving unrelated ones',
	{ timeout: 30_000 },
	(reason) =>
		withTempDir('harness-hygiene-unreg-', async (root) => {
			const fixture = hygieneFixture(root, hygieneTmux!);
			const unrelated = spawn('/bin/sleep', ['90']);
			let unregisteredPid: number | undefined;
			try {
				fixture.start();
				await expect
					.poll(
						() => existsSync(join(root, 'owned-pid')) && existsSync(join(root, 'unregistered-pid')),
						{ timeout: 15_000 }
					)
					.toBe(true);
				const ownedPid = Number(readFileSync(join(root, 'owned-pid'), 'utf8'));
				unregisteredPid = Number(readFileSync(join(root, 'unregistered-pid'), 'utf8'));
				expect(fixture.processAlive(ownedPid)).toBe(true);
				expect(fixture.processAlive(unregisteredPid)).toBe(true);
				if (reason === 'exit') mkdirSync(join(root, 'release'));
				if (reason === 'stop') fixture.stop();
				await expect.poll(fixture.report, { timeout: 15_000 }).toEqual({ remaining: [] });
				expect(fixture.processAlive(ownedPid)).toBe(false);
				expect(fixture.processAlive(unregisteredPid)).toBe(false);
				await expect.poll(fixture.hasSession).toBe(false);
				expect(fixture.processAlive(unrelated.pid!)).toBe(true);
			} finally {
				if (fixture.hasSession()) fixture.stop();
				await fixture.waitForCleanup();
				if (unregisteredPid && fixture.processAlive(unregisteredPid))
					process.kill(unregisteredPid, 'SIGKILL');
				unrelated.kill();
			}
		})
);
