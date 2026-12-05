import { appendFileSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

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

/**
 * As the real Hub is committed: its tsconfig extends the one SvelteKit generates, which is
 * ignored by git and so is never in the tree sent to the judging host, and the part imports a
 * TypeScript module, which cannot be loaded without it.
 */
export function generatedKitConfig(root: string, part: string) {
	const file = join(root, part);
	const script = '<script lang="ts">';
	const source = readFileSync(file, 'utf8').replace(script, `${script}\n\timport './shownNote';`);
	writeFileSync(file, source);
	writeFileSync(join(dirname(file), 'shownNote.ts'), 'export const shown: boolean = true;\n');
	const config = { extends: './.svelte-kit/tsconfig.json' };
	writeFileSync(join(root, 'packages/hub/tsconfig.json'), JSON.stringify(config, null, '\t'));
	appendFileSync(join(root, '.gitignore'), '.svelte-kit/\n');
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
