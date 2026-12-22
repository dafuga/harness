import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/**
 * Where a computer keeps its warm checkout. `ssh` is absent for this computer; its last word is
 * the remote command that reads a script from standard input, such as `exec setsid -w bash -s`.
 */
export interface Worker {
	ssh?: string[];
	repo: string;
	dir: string;
	/** Test runs side by side; a shared computer is given few. */
	workers?: number;
	/** Whether it renders pictures, which needs a checkout of their own. */
	pictures?: boolean;
	/** A shared computer's gate for heavy work, such as `heavy`: its lanes then run one at a time. */
	slot?: string;
	/** A command that takes one of the picture slots of a shared computer. */
	pictureSlot?: string;
}

export const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'";

function shell(worker: Worker, script: string) {
	const [command, ...args] = worker.ssh ?? ['bash', '-s'];
	const child = spawn(command!, args, { detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
	// The braces make the shell read all of the script before a step can read standard input.
	child.stdin!.end(`{ ${script}\nexit $?; }\n`);
	return child;
}

/**
 * Runs a shell script on a worker in its own process group. `stop` ends that group only, here or
 * over ssh, so one computer's failed lane never touches another session's work.
 */
export function onWorker(worker: Worker, script: string, onLine: (line: string) => void) {
	const child = shell(
		worker,
		'echo "@pid $$"; export PATH="$HOME/.local/bin:$HOME/.bun/bin:$PATH"; ' + script
	);
	let group = 0;
	const tail: string[] = [];
	const read = (line: string) => {
		if (line.startsWith('@pid ')) group = Number(line.slice(5));
		else {
			tail.push(line);
			if (tail.length > 8) tail.shift();
			onLine(line);
		}
	};
	for (const stream of [child.stdout!, child.stderr!])
		createInterface({ input: stream }).on('line', read);
	const done = new Promise<{ code: number | null; tail: string }>((resolve) =>
		child.on('close', (code) => resolve({ code, tail: tail.join('\n') }))
	);
	const stop = () => {
		if (child.exitCode !== null || !group) return;
		if (worker.ssh) shell(worker, 'kill -TERM -- -' + group);
		try {
			process.kill(-child.pid!, 'SIGTERM');
		} catch {
			// It ended on its own in the meantime.
		}
	};
	return { done, stop };
}

/** The checkout this tool runs from on a worker, and where its working files go. */
export const toolsDir = (worker: Worker) => worker.dir + '-tools';
export const stateDir = (worker: Worker) => worker.dir + '-state';
/** Pictures need a checkout no test writes into: the engine refuses a changed one. */
export const picturesDir = (worker: Worker) => worker.dir + '-pictures';

/** Brings the warm checkouts to their commits; installs only when the lockfile changed. */
export async function prepare(worker: Worker, commit: string, tools: string) {
	const times: Record<string, number> = {};
	const started = performance.now();
	let mark = started;
	const state = stateDir(worker);
	const checkout = (dir: string, at: string) =>
		`{ [ -d ${dir} ] || git -C ${worker.repo} worktree add -q --detach ${dir}; } && cd ${dir} && ` +
		`{ git cat-file -e ${at}^{commit} 2>/dev/null || git fetch -q origin ${at}; } && git checkout -qf --detach ${at}`;
	const install = (dir: string, mark: string) =>
		`cd ${dir} && lock=$(git hash-object bun.lock) && { [ "$lock" = "$(cat ${state}/${mark} 2>/dev/null)" ] || { bun install --frozen-lockfile >/dev/null && echo "$lock" > ${state}/${mark}; }; }`;
	const script = [
		`mkdir -p ${state}`,
		checkout(toolsDir(worker), tools),
		...(worker.pictures ? [checkout(picturesDir(worker), commit)] : []),
		checkout(worker.dir, commit),
		'echo @checkout',
		...(worker.pictures ? [install(picturesDir(worker), 'lock-pictures')] : []),
		install(worker.dir, 'lock'),
		`ln -sfn ${worker.dir}/node_modules ${toolsDir(worker)}/node_modules`,
		// Generated configs come first: without them a test file fails to load.
		`{ cd ${worker.dir}/packages/hub && bun run sync:shared >/dev/null && cd ${worker.dir}; }`,
		'echo @install',
		`bun ${toolsDir(worker)}/scripts/shared-checks/TestFactory/checkBatchFiles.ts ${state} ${worker.workers ?? 6}`
	].join(' && ');
	let listed = '';
	const run = onWorker(worker, script, (line) => {
		if (line === '@checkout' || line === '@install') {
			times[line.slice(1)] = (performance.now() - mark) / 1000;
			mark = performance.now();
		} else if (line.startsWith('{"files"')) listed = line;
	});
	const result = await run.done;
	if (result.code !== 0 || !listed) throw Error('Worker not ready: ' + result.tail);
	times.select = (performance.now() - mark) / 1000;
	return {
		times,
		listed: JSON.parse(listed) as {
			files: number;
			pictures: number;
			safety: number;
			workers: number;
		}
	};
}

/** Load and other people's test or build processes on a worker, as the run starts. */
export async function alsoRunning(worker: Worker) {
	const lines: string[] = [];
	const names = 'ember|vitest|playwright|vite build';
	await onWorker(
		worker,
		`uptime | sed 's/.*averages*: //'; ps -eo args= | grep -E '${names}' | grep -v -e grep -e ${quote(worker.dir)} | cut -c1-90 | sort | uniq -c | head -8`,
		(line) => lines.push(line.trim())
	).done;
	return { load: lines[0] ?? 'unknown', others: lines.slice(1) };
}
