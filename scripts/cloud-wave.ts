// Runs one `harness build page --parts` wave in a disposable cloud machine: throwaway Tracker,
// host-session model relay, and evidence published on the current branch. See cloud-wave.md.
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { chmod, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseWave, buildArguments } from './cloud-wave/wave';
import { startThrowawayTracker } from './cloud-wave/tracker';
import { nextRequests, replyToRequest } from './cloud-wave/relay';
import { publishEvidence } from './cloud-wave/publish';

const root = join(import.meta.dir, '..');
const home = process.env.CLOUD_WAVE_HOME ?? '/tmp/harness-cloud-wave';
const queue = join(home, 'queue');

/** A second start on one machine must not inherit the first run's Tracker or end marker. */
async function clearEarlierRun() {
	const earlier = await readFile(join(home, 'state.json'), 'utf8').catch(() => undefined);
	if (earlier) {
		const pid = (JSON.parse(earlier) as { trackerPid?: number }).trackerPid;
		try {
			if (pid) process.kill(pid, 'SIGTERM');
		} catch {
			// The earlier Tracker has already exited.
		}
		await delay(2000);
	}
	await rm(home, { recursive: true, force: true });
}

async function start(file: string) {
	const wave = parseWave(await readFile(file, 'utf8'));
	await clearEarlierRun();
	await mkdir(queue, { recursive: true, mode: 0o700 });
	await chmod(home, 0o700);
	await chmod(queue, 0o700);
	const runtime = await realpath(home);
	const tracker = await startThrowawayTracker(root, runtime);
	const env = {
		...process.env,
		...tracker.env,
		HARNESS_HOST_SESSION_QUEUE: join(runtime, 'queue')
	};
	const base = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root }).stdout.toString().trim();
	const out = openSync(join(runtime, 'build.json'), 'w');
	const err = openSync(join(runtime, 'build.err'), 'w');
	const script = ['"$@"', `echo $? > ${JSON.stringify(join(runtime, 'build.exit'))}`].join('; ');
	const argv = ['-c', script, 'sh', process.execPath, ...buildArguments(wave)];
	const child = spawn('sh', argv, { cwd: root, env, detached: true, stdio: ['ignore', out, err] });
	child.unref();
	const state = { wave, base, startedAt: new Date().toISOString(), trackerPid: tracker.pid };
	await writeFile(join(runtime, 'state.json'), JSON.stringify(state, null, 2));
	console.log(JSON.stringify({ started: wave.name, base, pid: child.pid, home: runtime }));
}

async function main([command, ...args]: string[]) {
	if (command === 'start' && args[0]) return start(args[0]);
	if (command === 'next') return console.log(JSON.stringify(await nextRequests(home), null, 2));
	if (command === 'reply' && args[0] && args[1]) return replyToRequest(home, args[0], args[1]);
	if (command === 'decline' && args[0]) return replyToRequest(home, args[0], undefined);
	if (command === 'publish') return console.log(await publishEvidence(root, home));
	console.error(
		'Usage: cloud-wave.ts start <wave.json> | next | reply <step> <file> | decline <step> | publish'
	);
	process.exitCode = 2;
}

await main(process.argv.slice(2));
