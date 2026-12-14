// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { createHash, randomUUID } from 'node:crypto';
import { landingDecision } from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { fetchNativeTracker } from './fetchNativeTracker';
import { trackerLandingGit } from './trackerLandingGit';
import { trackerLandPull, reconcileLanding } from './trackerLandPull';
import type { FactoryLandingReceipt } from './trackerLandPull.types';

export function isTrackerCoordinationCommand(verb: string) {
	return verb === 'land' || verb === 'claim';
}

export async function runTrackerCoordination(args: string[], config: TrackerNodeConfig) {
	const [action, id, ...words] = args;
	try {
		if (action === 'land' && id === '--record-receipt') {
			await recordReceipt(config, words);
			return 0;
		}
		if (!id || !words.length)
			throw new ExpectedCliError('Usage: tracker claim ITEM PATH... or tracker land ITEM PR');
		if (action === 'claim') {
			const reply = await claim(config, id, words);
			console.log(reply.reason);
			return reply.allowed ? 0 : 1;
		}
		await land(config, id, words);
		return 0;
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
	const identity =
		process.env.CODEX_THREAD_ID ??
		process.env.CLAUDE_SESSION_ID ??
		process.env.TMUX_PANE ??
		String(process.ppid);
	const run = process.env.TRACKER_RUN_ID;
	return send(config, 'claim', {
		id,
		areas: words,
		session: createHash('sha256').update(identity).digest('hex'),
		...(run && { run: Number(run) })
	});
}

async function land(config: TrackerNodeConfig, id: string, words: string[]) {
	const reconcile = words.length === 2 && words[1] === '--reconcile';
	const direct = words.length === 2 && words[1] === '--direct';
	if ((!reconcile && !direct && words.length !== 1) || !/^[1-9]\d{0,9}$/.test(words[0]))
		throw new ExpectedCliError('Usage: tracker land ITEM PR [--direct | --reconcile]');
	const controller = new AbortController();
	const abort = () => controller.abort();
	process.once('SIGINT', abort);
	process.once('SIGTERM', abort);
	try {
		console.log(
			await (reconcile ? reconcileLanding : trackerLandPull)(
				{
					id,
					pr: Number(words[0]),
					direct,
					attachFactoryReceipt: (receipt) =>
						attachFactoryReceipt(config, id, Number(words[0]), receipt)
				},
				(req) => send(config, 'landing', { ...req }),
				trackerLandingGit(process.cwd(), controller.signal),
				controller.signal
			)
		);
	} finally {
		process.off('SIGINT', abort);
		process.off('SIGTERM', abort);
	}
}

async function attachFactoryReceipt(
	config: TrackerNodeConfig,
	id: string,
	pr: number,
	{ base, head, tree, checks }: FactoryLandingReceipt
) {
	const receipt = `PR #${pr} passed TestFactory at head ${head} (base ${base}, tree ${tree}). Checks: ${checks.join(', ')}`;
	const response = await fetchNativeTracker(
		config,
		{ method: 'PATCH', path: '/items/' + encodeURIComponent(id), body: { append_note: receipt } },
		config.node
	);
	if (!response.ok) throw new ExpectedCliError('Tracker could not attach the TestFactory receipt');
}
