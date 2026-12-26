import { execFileSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { workerScript } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedWorkerProcess';

const pane = 'auto-hyg123-r1';
const token = 'b'.repeat(64);
const sleep = '/bin/sleep';

export function findHygieneTmux() {
	return ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(existsSync);
}

export function hygieneFixture(root: string, tmux: string) {
	const ledger = join(root, 'hygiene');
	mkdirSync(ledger, { mode: 0o700 });
	const worker = join(root, 'worker');
	const harness = join(root, 'harness');
	const job = join(root, 'job');
	const socket = basename(root);
	const command = (args: string[]) =>
		execFileSync(tmux, ['-L', socket, ...args], { stdio: 'ignore', timeout: 5000 });
	writeFixturePrograms({ root, worker, harness, job });
	const env = {
		HOME: root,
		HARNESS_EXECUTABLE: harness,
		HARNESS_TRACKER_HYGIENE: ledger,
		HARNESS_TRACKER_MAX_RUN_MINUTES: '1',
		HARNESS_TRACKER_TMUX: tmux,
		HARNESS_TRACKER_SOCKET: socket,
		HARNESS_TRACKER_PANE: pane
	};
	const report = () => readCleanupReport(join(ledger, 'cleanup.json'));
	return {
		start() {
			command([
				'-f',
				'/dev/null',
				'new-session',
				'-d',
				'-s',
				pane,
				'-e',
				'HARNESS_TRACKER_ATTEMPT=' + token,
				'/usr/bin/env',
				'-i',
				...Object.entries(env).map(([name, value]) => name + '=' + value),
				'/bin/sh',
				worker,
				root,
				token,
				'/bin/sh',
				job
			]);
		},
		stop: () => command(['kill-session', '-t', '=' + pane]),
		hasSession: () => sessionIsRunning(command),
		async waitForCleanup() {
			return waitForCleanup(report);
		},
		report,
		processAlive: processIsRunning
	};
}

function readCleanupReport(file: string): { remaining: string[] } | undefined {
	return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
}

function writeFixturePrograms({
	root,
	worker,
	harness,
	job
}: Record<'root' | 'worker' | 'harness' | 'job', string>) {
	writeFileSync(worker, workerScript, { mode: 0o700 });
	writeFileSync(
		harness,
		`#!/bin/sh\nexec "${execFileSync('/bin/sh', ['-c', 'command -v bun'], { encoding: 'utf8' }).trim()}" "${resolve('src/cli/index.ts')}" "$@"\n`,
		{ mode: 0o700 }
	);
	writeFileSync(job, fixtureJob(root), { mode: 0o700 });
}

function fixtureJob(root: string) {
	const orphanScript =
		"const { spawn } = require('node:child_process');" +
		"const c = spawn(process.execPath, ['-e', \"process.on('SIGHUP',()=>{});process.on('SIGTERM',()=>{});setTimeout(()=>process.exit(0),90000)\"], { detached: true, stdio: 'ignore' });" +
		'c.unref();' +
		`require('node:fs').writeFileSync(${JSON.stringify(join(root, 'unregistered-pid'))}, String(c.pid));`;
	return `#!/bin/sh
set -eu
"$HARNESS_EXECUTABLE" hygiene process -- /bin/sh -c '${sleep} 90 & echo $! > "$1"; wait' -- '${join(root, 'owned-pid')}'
"${process.execPath}" -e ${JSON.stringify(orphanScript)}
while [ ! -d '${join(root, 'release')}' ]; do
	${sleep} 0.1
done
`;
}

function processIsRunning(pid: number) {
	try {
		const state = execFileSync('/bin/ps', ['-p', String(pid), '-o', 'stat='], {
			encoding: 'utf8'
		}).trim();
		return state.length > 0 && !state.startsWith('Z');
	} catch {
		return false;
	}
}

async function waitForCleanup(report: () => { remaining: string[] } | undefined) {
	for (let attempt = 0; attempt < 25 && !report(); attempt++) await delay(200);
}

function sessionIsRunning(command: (args: string[]) => void) {
	try {
		command(['has-session', '-t', '=' + pane]);
		return true;
	} catch {
		return false;
	}
}
