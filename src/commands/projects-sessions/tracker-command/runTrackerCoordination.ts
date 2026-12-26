// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
	landingDecision,
	replayRequest
} from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { fetchNativeTracker } from './fetchNativeTracker';
import { landingRefusal } from './trackerLandingFailure';
import { trackerLandingRepository } from './trackerLandingGit';

export function isTrackerCoordinationCommand(verb: string) {
	return verb === 'land' || verb === 'claim' || verb === 'replay';
}

export async function runTrackerCoordination(args: string[], config: TrackerNodeConfig) {
	const [action, id, ...words] = args;
	try {
		if (action === 'land' && id === '--record-receipt') {
			await recordReceipt(config, words);
			return 0;
		}
		if (action === 'replay') return await replay(config, id, words);
		if (!id || !words.length)
			throw new ExpectedCliError(
				'Usage: tracker claim ITEM [--release | --replace] PATH... or tracker land ITEM PR'
			);
		if (action === 'claim') {
			const reply = await claim(config, id, words);
			console.log(reply.reason);
			return reply.allowed ? 0 : 1;
		}
		return await land(config, id, words);
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Tracker coordination failed');
		return 1;
	}
}

async function recordReceipt(config: TrackerNodeConfig, words: string[]) {
	const [repo, base, tree, head, mode, checks, requestId] = words;
	const checkCount = Number(checks);
	if (
		!repo ||
		!base ||
		!tree ||
		!head ||
		(mode !== 'focused' && mode !== 'release') ||
		!(checkCount > 0)
	)
		throw new ExpectedCliError(
			'Usage: tracker land --record-receipt REPO BASE TREE HEAD MODE CHECKS [REQUEST_ID]'
		);
	const reply = await send(config, 'landing', {
		action: 'record-receipt',
		ticket: randomUUID(),
		repo,
		base,
		tree,
		head,
		mode,
		checkCount,
		...(requestId ? { requestId } : {})
	});
	if (!reply.allowed) throw new ExpectedCliError(reply.reason);
	console.log(reply.reason);
}

async function send(config: TrackerNodeConfig, command: string, body: Record<string, unknown>) {
	const reply = await fetchNativeTracker(
		config,
		{ method: 'POST', path: '/coordination/' + command, body },
		config.node
	);
	const result = landingDecision.safeParse(await reply.json());
	if (!result.success)
		throw new ExpectedCliError('Tracker coordination is unavailable on this node');
	return result.data;
}

async function claim(config: TrackerNodeConfig, id: string, words: string[]) {
	const mode = ['--release', '--replace'].includes(words[0]) ? words[0].slice(2) : undefined;
	const paths = mode ? words.slice(1) : words;
	if (!paths.length || paths.some((path) => path.startsWith('--')))
		throw new ExpectedCliError('Usage: tracker claim ITEM [--release | --replace] PATH...');
	const identity =
		process.env.CODEX_THREAD_ID ??
		process.env.CLAUDE_SESSION_ID ??
		process.env.TMUX_PANE ??
		String(process.ppid);
	const run = process.env.TRACKER_RUN_ID;
	return send(config, 'claim', {
		id,
		areas: paths,
		mode,
		session: createHash('sha256').update(identity).digest('hex'),
		...(run && { run: Number(run) })
	});
}

async function replay(config: TrackerNodeConfig, action: string, words: string[]) {
	const [id, base, ticket] = words;
	if (words.length !== (action === 'freeze' ? 2 : 3)) throw new ExpectedCliError(replayUsage);
	const req = replayRequest.safeParse({
		action,
		id,
		base,
		ticket: ticket ?? randomUUID(),
		repo: await trackerLandingRepository(process.cwd(), new AbortController().signal)
	});
	if (!req.success) throw new ExpectedCliError(replayUsage);
	const reply = await send(config, 'landing', req.data);
	console.log(reply.reason);
	if (reply.freezeTicket) console.log(`Replay ticket: ${reply.freezeTicket}`);
	return reply.allowed ? 0 : 1;
}

const replayUsage = 'Usage: tracker replay freeze ITEM SHA | tracker replay thaw ITEM SHA TICKET';

/** The checkout's own Harness lands it: the tracker program does not carry the factory steps. */
async function land(config: TrackerNodeConfig, id: string, words: string[]) {
	if (!words.length)
		throw new ExpectedCliError('Usage: tracker land ITEM PR [any harness land option]');
	const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
	if (!existsSync(join(root, 'src/cli/index.ts')))
		throw new ExpectedCliError('Run tracker land from a Harness checkout.');
	const args = ['src/cli/index.ts', 'land', ...words, '--item', id];
	const path = `${process.env.PATH ?? ''}:${dirname(process.execPath)}`;
	const env = { ...process.env, PATH: path };
	const { status, output } = await runLanding(args, root, env);
	const pr = words[0].replace(/^#/, '');
	const refusal = status === 1 && landingRefusal(output);
	if (refusal && /^\d+$/.test(pr)) {
		const base = revision(root, 'origin/main');
		const head = revision(root, 'HEAD');
		const text = `Tracker land #${pr} exited 1: ${refusal}. Local base ${base} head ${head}`;
		try {
			const reply = await fetchNativeTracker(
				config,
				{
					method: 'POST',
					path: '/items/' + encodeURIComponent(id) + '/note',
					body: { text }
				},
				config.node
			);
			if (!reply.ok) throw new Error();
		} catch {
			console.error('Could not report landing blocker to Tracker:', text);
		}
	}
	return status;
}

function revision(root: string, ref: string) {
	const result = spawnSync('git', ['rev-parse', '--verify', ref], { cwd: root, encoding: 'utf8' });
	return result.status === 0 ? result.stdout.trim() : 'unknown';
}

function runLanding(args: string[], cwd: string, env: typeof process.env) {
	return new Promise<{ status: number; output: string }>((resolve, reject) => {
		const child = spawn('bun', args, { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] });
		let stdout = '',
			stderr = '';
		child.stdout.on('data', (data: Buffer) => {
			process.stdout.write(data);
			stdout = (stdout + data).slice(-16384);
		});
		child.stderr.on('data', (data: Buffer) => {
			process.stderr.write(data);
			stderr = (stderr + data).slice(-16384);
		});
		child.once('error', reject);
		child.once('close', (code) =>
			resolve({ status: code ?? 1, output: args.includes('--json') ? stdout || stderr : stderr })
		);
	});
}
