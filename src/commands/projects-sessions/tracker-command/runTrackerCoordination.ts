// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { createHash, randomUUID } from 'node:crypto';
import {
	landingDecision,
	replayRequest
} from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import { parseArgs } from 'node:util';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { fetchNativeTracker } from './fetchNativeTracker';
import { trackerLandingRepository } from './trackerLandingGit';
import { LandCommand } from '../LandCommand';
import { createLandGitAdapter } from '../../../workflows/projects-sessions/land-pull-request/landGitAdapter';
import { createLandTrackerReporter } from '../../../workflows/projects-sessions/land-pull-request/landTrackerReporter';
import { createLandUnitAdapter } from '../../../workflows/projects-sessions/land-pull-request/landUnitRunner';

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

async function land(config: TrackerNodeConfig, id: string, words: string[]) {
	const { values, positionals } = parseArgs({
		args: words,
		allowPositionals: true,
		options: {
			'skip-tests': { type: 'boolean' },
			'accept-tolerances': { type: 'boolean' },
			by: { type: 'string' },
			full: { type: 'boolean' },
			share: { type: 'string' },
			repo: { type: 'string' },
			json: { type: 'boolean' }
		}
	});
	if (positionals.length !== 1) {
		throw new ExpectedCliError(
			'Usage: tracker land ITEM PR [--skip-tests] [--accept-tolerances] [--by WHO] [--full]'
		);
	}
	return new LandCommand().run(
		positionals[0],
		{
			item: id,
			skipTests: Boolean(values['skip-tests']),
			acceptTolerances: Boolean(values['accept-tolerances']),
			by: values.by,
			full: Boolean(values.full),
			share: values.share,
			repo: values.repo,
			json: Boolean(values.json)
		},
		{
			git: createLandGitAdapter(process.cwd()),
			units: createLandUnitAdapter(),
			tracker: createLandTrackerReporter(config)
		}
	);
}
