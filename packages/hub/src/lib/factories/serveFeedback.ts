import type { HomeDeps } from '../../routes/api/hub-home/homePolicy.types';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { queueChat } from '../../routes/api/hub-home/homeChatStore';
import { ringAccount } from '../../routes/api/sync/syncAccount';
import { prepareFeedback, feedbackResult } from './FeedbackServerFactory';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const reply = (status: number, received = false) =>
	Response.json({ received }, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function serveFeedback({ request, platform }: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	return submitFeedback(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		db: config.DB,
		accounts: config.ACCOUNT_SYNC,
		now: Date.now()
	});
}

export async function submitFeedback(
	request: Request,
	deps: Pick<HomeDeps, 'ownerId' | 'sessions' | 'db' | 'accounts' | 'now'>
) {
	let input: unknown;
	try {
		input = JSON.parse(await readOverviewText(request, 8192));
	} catch {
		return reply(400);
	}
	const session = await deps.sessions?.resolve(request);
	if (!session || session.actor.id !== deps.ownerId) return reply(403);
	const actor = session.actor.id;
	const intent = await prepareFeedback(input, actor);
	if (!intent) return reply(400);
	if (!deps.db) return reply(503);
	const receipt = await queueChat(deps.db, actor, intent, deps.now);
	if (receipt?.status === 'queued') await ringAccount(deps.accounts ?? null, actor, 'chat');
	const result = feedbackResult(intent, receipt);
	return reply(result.status, result.received);
}
