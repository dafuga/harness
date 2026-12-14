import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { trackerHealthRelayChecks } from '../src/services/projects-sessions/tracker-health-service/trackerHealthRelayChecks';

const script = resolve('scripts/tracker-relay.sh');
let root = '';
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Runs the relay with fake tools; the fake ssh runs the preflight here and logs the tunnel. */
function relay(fake: { holder?: string; answers?: boolean; hub?: boolean }) {
	root = mkdtempSync(join(tmpdir(), 'tracker-relay-'));
	const tool = (name: string, body: string) => {
		writeFileSync(join(root, name), `#!/bin/sh\n${body}\n`);
		chmodSync(join(root, name), 0o755);
	};
	tool('ssh', `case " $* " in *" -N "*) echo "$*" >"${root}/tunnel" ;; *) sh -s -- 7702 ;; esac`);
	// The first probe is the local hub; the rest come from the spoke.
	tool(
		'curl',
		`if [ ! -f "${root}/probed" ]; then : >"${root}/probed"; exit ${fake.hub === false ? 7 : 0}; fi\nexit ${fake.answers ? 0 : 28}`
	);
	tool('lsof', fake.holder ? 'echo 4242' : 'exit 1');
	tool('ps', `echo "${fake.holder}  "`);
	tool('id', 'echo me');
	tool('sleep', ':');
	// `kill` is a shell builtin, so shadow it through the sh that the fake ssh starts.
	tool('sh', `exec /bin/bash -c 'kill() { echo "$1" >>"${root}/killed"; }; eval "$(cat)"' sh "$3"`);
	const run = spawnSync('/bin/bash', [script, 'spoke', '7702', root], {
		env: { PATH: `${root}:/usr/bin:/bin` },
		encoding: 'utf8'
	});
	expect(run.status, run.stderr).toBe(0);
	const read = (name: string) => {
		try {
			return readFileSync(join(root, name), 'utf8').trim();
		} catch {
			return '';
		}
	};
	expect(read('tunnel')).toContain('-R 127.0.0.1:7702:127.0.0.1:7702 spoke');
	return { killed: read('killed'), output: run.stdout };
}

test('a silent forward-only session left on the port is ended before binding', () => {
	expect(relay({ holder: 'sshd-session: me' }).killed).toBe('4242');
});

test.each([
	['a listener that still answers', { holder: 'sshd-session: me', answers: true }],
	['another program', { holder: 'node server.js' }],
	['a command session', { holder: 'sshd-session: me@notty' }],
	['another user', { holder: 'sshd-session: other' }],
	['anything while the local hub is down', { holder: 'sshd-session: me', hub: false }],
	['a free port', {}]
])('leaves %s alone', (_, fake) => {
	expect(relay(fake).killed).toBe('');
});

test('health fails only when the relay keeps restarting', () => {
	root = mkdtempSync(join(tmpdir(), 'tracker-relay-'));
	const now = 1_000_000_000;
	const starts = (ages: number[]) => ages.map((age) => now / 1000 - age).join('\n');
	writeFileSync(join(root, 'looping.relay-starts'), starts([1, 20, 40, 60, 80, 100]));
	writeFileSync(join(root, 'steady.relay-starts'), starts([10, 400, 500, 600, 700, 800]));
	const ok = Object.fromEntries(trackerHealthRelayChecks(root, now).map((c) => [c.name, c.ok]));
	expect(ok).toEqual({ relay_looping: false, relay_steady: true });
});
