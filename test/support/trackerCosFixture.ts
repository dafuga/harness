import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';
import { chiefOfStaffPrompts } from '../../src/services/projects-sessions/tracker-cos-supervisor/cosPrompts';

export const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(
	existsSync
);
export const minute = 60_000;

/** A Claude stand-in that registers its session and transcript the way the real one does. */
const claudeProgram = `#!${process.execPath}
const fs = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const home = process.env.HOME;
const resumed = value('--resume');
fs.appendFileSync(join(home, 'launches'), JSON.stringify({ args, cwd: process.cwd() }) + '\\n');
if (resumed && fs.existsSync(join(home, 'refuse-resume'))) process.exit(1);
const sessionId = resumed ?? value('--session-id');
const sessions = join(home, '.claude', 'sessions');
const project = join(home, '.claude', 'projects', 'chief');
for (const directory of [sessions, project]) fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(join(project, sessionId + '.jsonl'), '{}\\n');
fs.writeFileSync(join(sessions, process.pid + '.json'),
	JSON.stringify({ pid: process.pid, sessionId, cwd: process.cwd(), kind: 'interactive' }));
setInterval(() => {}, 1000);
`;

/**
 * An account login shell such as fish, which tmux hands a one-string command and which cannot read a
 * POSIX line. Under launchd it is what SHELL names. A shell opened for a person still stays open.
 */
const loginShellProgram = `#!/bin/sh
[ "$1" = -c ] && exit 0
exec /bin/sh
`;

/** Every check runs with that login shell, whatever shell started the tests. */
function useLoginShell(path: string): () => void {
	const inherited = process.env.SHELL;
	process.env.SHELL = path;
	return () => {
		if (inherited === undefined) delete process.env.SHELL;
		else process.env.SHELL = inherited;
	};
}

const trackerProgram = `#!/bin/sh
printf '%s\\n' "$*" >> "$(dirname "$0")/tracker-calls"
`;

export function cosFixture(temporary: string) {
	const root = realpathSync(temporary);
	const home = join(root, 'home');
	const directory = join(root, 'chief-of-staff');
	for (const path of [home, directory]) mkdirSync(path, { mode: 0o700 });
	const program = (name: string, text: string) => {
		const path = join(home, name);
		writeFileSync(path, text, { mode: 0o700 });
		return path;
	};
	const socket = 'harness-cos-' + basename(root);
	let offset = 0;
	const options: CosSupervisorOptions = {
		session: 'cos',
		directory,
		// The real Chief of Staff may be running on this computer under its own name.
		name: `Drill Chief ${basename(root)}`,
		model: 'claude-opus-5-5',
		effort: 'high',
		prompts: chiefOfStaffPrompts,
		claude: program('claude', claudeProgram),
		tracker: program('tracker', trackerProgram),
		tmux: tmux!,
		socket,
		home,
		stateDirectory: join(root, 'state'),
		item: 'wgv8gr1234',
		settleMs: 50,
		verifyMs: 1500,
		now: () => Date.now() + offset
	};
	const restoreShell = useLoginShell(program('login-shell', loginShellProgram));
	const read = (name: string) =>
		existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf8').trim().split('\n') : [];
	const run = (...args: string[]) =>
		execFileSync(tmux!, ['-L', socket, ...args], { encoding: 'utf8', stdio: 'pipe' });
	return {
		options,
		root,
		home,
		tmux: run,
		advance: (ms: number) => (offset += ms),
		launches: () =>
			read('launches').map((line) => JSON.parse(line) as { args: string[]; cwd: string }),
		trackerCalls: () => read('tracker-calls'),
		stop: () => {
			restoreShell();
			try {
				run('kill-server');
			} catch {
				// The private server is already gone.
			}
		}
	};
}
