import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The host the repository's own `harness.build.json` judges on. */
export const judgingHost = 'dcnuc3';
/** The computer the tests say they run on: never the judging host, wherever they run. */
export const elsewhere = 'build-mac';

const ssh = (config: string) => ({
	...{ config, user: 'harness', checkout: '/srv/harness', folder: '/srv/judge' }
});

/** Name the judging host in a project, and how a computer off it gets there. */
export function judgingProject(root: string, config = '~/nuc.conf') {
	const judging = { host: judgingHost, ssh: ssh(config) };
	writeFileSync(join(root, 'harness.build.json'), JSON.stringify({ judging }));
}

/** A MOCK run on another computer: the folder stands in for the judging host. */
export const handedEnv = (standIn: string) => ({
	...{ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
	LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
	HARNESS_BUILD_MOCK: '1',
	HARNESS_JUDGE_MOCK_COMPUTER: elsewhere,
	HARNESS_JUDGE_MOCK_HOST: standIn
});

/** An `ssh` on PATH that only writes down what it was asked: no connection is ever made. */
export function recordingSsh(folder: string) {
	const bin = join(folder, 'bin');
	const log = join(folder, 'ssh.log');
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, 'ssh'), `#!/bin/sh\nprintf '%s\\n' "$@" >>"${log}"\ncat >/dev/null\n`);
	chmodSync(join(bin, 'ssh'), 0o755);
	return { path: `${bin}:${process.env.PATH}`, asked: () => readFileSync(log, 'utf8') };
}
