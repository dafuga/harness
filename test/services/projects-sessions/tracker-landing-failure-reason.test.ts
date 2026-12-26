import { runTrackerCoordination } from '../../../src/commands/projects-sessions/tracker-command/runTrackerCoordination';
import { setImmediate } from 'node:timers';
import { DatabaseSync } from 'node:sqlite';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { landingRefusal } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingFailure';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function writeExecutable(path: string, body: string) {
	writeFileSync(path, body, 'utf8');
	chmodSync(path, 0o755);
}

function failureFixture() {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-failure-'));
	const repo = join(folder, 'repo');
	const bin = join(folder, 'bin');
	mkdirSync(join(repo, 'scripts/shared-checks'), { recursive: true });
	mkdirSync(bin, { recursive: true });
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	git(repo, 'remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
	writeFileSync(
		join(repo, 'package.json'),
		JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
	);
	writeFileSync(join(repo, 'scripts/shared-checks/checkUnitRun.ts'), '// stub\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(join(repo, 'README.md'), 'feature\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	const blocked = JSON.stringify({
		schemaVersion: 1,
		status: 'blocked',
		mode: 'focused',
		base,
		testedCommit: head,
		tree,
		checks: [],
		requiredHost: 'harbor-mbp-2',
		detail: 'Submit the exact candidates on harbor-mbp-2.',
		commit: head
	});
	return { folder, repo, bin, base, head, tree, blocked };
}

test('trackerLandingGit rejects old remote placement hints locally', async () => {
	const fx = failureFixture();
	writeExecutable(join(fx.bin, 'bun'), `#!/bin/sh\nprintf '%s\\n' '${fx.blocked}'\nexit 1\n`);
	writeExecutable(
		join(fx.bin, 'ssh'),
		'#!/bin/sh\nprintf "line 1\\nline 2\\ntracker: host work lease could not be renewed.\\n" >&2\nexit 75\n'
	);
	const previousPath = process.env.PATH ?? '';
	const previousRunId = process.env.TRACKER_RUN_ID;
	process.env.PATH = `${fx.bin}:${previousPath}`;
	delete process.env.TRACKER_RUN_ID;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.check('rrv49p', fx.head, fx.base)).rejects.toThrow(
			/Landing command failed: harness test units .*exit 1/
		);
	} finally {
		process.env.PATH = previousPath;
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('trackerLandingGit names the exit code and stderr when local bun run fails', async () => {
	const fx = failureFixture();
	writeExecutable(
		join(fx.bin, 'bun'),
		'#!/bin/sh\nprintf "shared check crashed: database locked\\n" >&2\nexit 2\n'
	);
	const previousPath = process.env.PATH ?? '';
	process.env.PATH = `${fx.bin}:${previousPath}`;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.check('rrv49p', fx.head, fx.base)).rejects.toThrow(
			/Landing command failed: harness test units \(exit 2; shared check crashed: database locked\)/
		);
	} finally {
		process.env.PATH = previousPath;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('trackerLandingGit names the exit code and stderr when a git landing command fails', async () => {
	const fx = failureFixture();
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.tree('0'.repeat(40))).rejects.toThrow(
			/Landing command failed: git rev-parse \(exit 128; /
		);
	} finally {
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

const legacy = 'Shared focused check entry point from tzd4cw is required before landing';

test('only terminal landing prerequisites require intervention', () => {
	expect(landingRefusal(legacy)).toBe('obsolete shared-check prerequisite');
	expect(landingRefusal('Exact checks pending')).toBeUndefined();
	expect(landingRefusal('read-change: CHANGE_UNREADABLE')).toBeUndefined();
	expect(landingRefusal('read-change: CHANGE_NOT_LANDABLE')).toBe('preflight refused');
	expect(landingRefusal('read-change: Exact checks pending')).toBeUndefined();
	expect(landingRefusal('Unit receipt does not match the landing candidate')).toBe(
		'invalid exact-check receipt'
	);
});

test('run #873 reports each obsolete prerequisite once and leaves pending exact checks alone', async () => {
	const db = new DatabaseSync(':memory:');
	const controller = new AbortController();
	try {
		let at = Date.UTC(2026, 11, 26, 5, 26);
		const now = () => at;
		const { store } = stallRetroRuntime(db, now);
		const itemId = '8vhv564hv7';
		store.appendLocal({
			itemId,
			fields: { title: 'Replay', status: 'in_progress', kind: 'task', project: 'harness' }
		});
		const local = () => Object.values(readWatchdogAlerts(store));
		const sent: string[] = [];
		const round = trackerCosRound(
			store,
			{
				scan: async () => [],
				nudge: async () => false,
				send: async (batch) => {
					sent.push(...batch.map((a) => a.reason));
					return true;
				}
			},
			{ local, now }
		);
		await round.run(controller.signal, false);
		for (const pr of [3283, 3283, 3287]) {
			store.appendLocal({ itemId, fields: { 'note+': `Tracker land #${pr} exited 1: ${legacy}` } });
		}
		store.appendLocal({
			itemId,
			fields: { 'note+': 'Tracker land #3287 exited 1: Exact checks pending' }
		});
		await new Promise((resolve) => setImmediate(resolve));
		expect(sent).toHaveLength(2);
		for (const pr of [3283, 3287])
			expect(sent.find((text) => text.includes('#' + pr))).toContain('Receipt absent');
		expect(local()).toHaveLength(2);
		expect(round.acknowledge(cosReceiptReference(local()[0]))).toBe(true);
		expect(round.alerts()).toHaveLength(1);
		at += 1000;
		store.appendLocal({ itemId, fields: { 'note+': 'Merged #3287 abcdef012345' } });
		expect(round.alerts()).toHaveLength(0);
	} finally {
		controller.abort();
		db.close();
	}
});

test('tracker land keeps the exit code and forwards only the known refusal and local revisions', async () => {
	const fx = failureFixture();
	const config = {
		version: 1,
		role: 'hub',
		node: 'fixture',
		apiPort: 1,
		syncPort: 2,
		database: '',
		legacyFenceFile: '',
		syncSecretFile: ''
	} as const;
	const previous = process.env.PATH;
	const send = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({}));
	try {
		mkdirSync(join(fx.repo, 'src/cli'), { recursive: true });
		writeFileSync(join(fx.repo, 'src/cli/index.ts'), '');
		git(fx.repo, 'update-ref', 'refs/remotes/origin/main', fx.base);
		// Only the initial root lookup needs a stand-in. Run rev-parse in the fixture checkout.
		const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
		writeExecutable(join(fx.bin, 'git'), `#!/bin/sh\nexec "${realGit}" -C "${fx.repo}" "$@"\n`);
		process.env.PATH = `${fx.bin}:${previous}`;
		const refuse = (text: string) =>
			writeExecutable(join(fx.bin, 'bun'), `#!/bin/sh\necho '${text}' >&2\nexit 1\n`);
		refuse(
			'Shared focused check entry point from tzd4cw is required before landing (diagnostic omitted)'
		);
		const args = ['land', '8vhv56', '3283'];
		expect(await runTrackerCoordination(args, config)).toBe(1);
		expect(send.mock.calls[0][0]).toContain('/items/8vhv56/note');
		expect(JSON.parse(String(send.mock.calls[0][1]?.body)).text).toBe(
			`Tracker land #3283 exited 1: obsolete shared-check prerequisite. Local base ${fx.base} head ${fx.head}`
		);
		refuse('Exact checks pending');
		expect(await runTrackerCoordination(args, config)).toBe(1);
		expect(send).toHaveBeenCalledTimes(1);
	} finally {
		send.mockRestore();
		process.env.PATH = previous;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});
