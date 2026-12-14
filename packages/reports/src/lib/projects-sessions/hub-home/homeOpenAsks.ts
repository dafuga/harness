// @harness-uid u_nz6sw6sbnv
import { trackerStructuredAsk } from '../../../../../../src/utils/projects-sessions/trackerStructuredAsk';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { homeText } from './homeTrackerText';
import type { HomeAgent, HomeOpenAsk } from './hubHome.types';
import type { HomeOpenAsksRead } from './homeReads.types';

const listed = 100;
const containerViewerUrl = 'https://browser-viewer.novaylo.com/';

/** Returns the configured viewer URL only when the ask explicitly includes it. */
export function browserViewerUrl(question?: string): string | undefined {
	return question?.split(/\s+/u).includes(containerViewerUrl) ? containerViewerUrl : undefined;
}

/**
 * The one list "needs you" counts and shows: every open structured ask, oldest first. The caller
 * passes only items that may be displayed.
 */
export function buildHomeOpenAsks(items: TrackerItemRecord[]): HomeOpenAsk[] {
	return items
		.filter((item) => trackerStructuredAsk(item))
		.sort((a, b) => Date.parse(askedAt(a)) - Date.parse(askedAt(b)) || a.id.localeCompare(b.id))
		.slice(0, listed)
		.map((item) => {
			const agent = homeText(item.agent, 200) ?? 'Tracker';
			return {
				itemId: item.id,
				agentId: agent,
				agentName: agent,
				title: homeText(item.title, 500) ?? 'Untitled task',
				question: homeText(item.question, 2000) ?? '',
				options: item.options ?? [],
				...(item.confirm && { confirm: item.confirm }),
				...(item.attachments && { attachments: item.attachments }),
				since: new Date(askedAt(item)).toISOString()
			};
		});
}

/** @pure The open-questions answer: the listed asks, and how many are open in all. */
export function homeOpenAsksRead(items: TrackerItemRecord[], now: number): HomeOpenAsksRead {
	return {
		asks: buildHomeOpenAsks(items),
		total: items.filter(trackerStructuredAsk).length,
		readAt: new Date(now).toISOString()
	};
}

function askedAt(item: TrackerItemRecord): string {
	return item.askedAt ?? item.updated_at;
}

/** A project whose ask has no agent card still needs a chat to answer it in. */
export function askChatAgents(agents: HomeAgent[], asks: HomeOpenAsk[]): HomeAgent[] {
	const known = new Set(agents.map((agent) => agent.id));
	const missing = new Map(
		asks.filter((ask) => !known.has(ask.agentId)).map((ask) => [ask.agentId, ask])
	);
	return [...missing.values()].map((ask) => ({
		id: ask.agentId,
		name: ask.agentName,
		state: 'needs-you',
		sessions: 0,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId: ask.itemId,
		task: ask.title,
		machine: null,
		model: null,
		since: ask.since,
		question: ask.question,
		options: ask.options,
		...(ask.confirm && { confirm: ask.confirm }),
		messages: []
	}));
}

/** An older Mac sends no list, so only its agents' own questions that are structured count. */
export function agentOpenAsks(agents: HomeAgent[]): HomeOpenAsk[] {
	return agents.flatMap((agent) => {
		const { itemId, question, options } = agent;
		if (!itemId || !question || !options) return [];
		if (!trackerStructuredAsk({ needs_daniel: true, question, options })) return [];
		return [
			{
				itemId,
				agentId: agent.id,
				agentName: agent.name,
				title: agent.task,
				question,
				options,
				...(agent.confirm && { confirm: agent.confirm }),
				since: agent.since
			}
		];
	});
}

/** An agent needs you exactly when the list has an ask of its own; otherwise it shows no question. */
export function withListedAsk(agent: HomeAgent, asks: HomeOpenAsk[]): HomeAgent {
	const mine = asks.filter((ask) => ask.agentId === agent.id);
	const shown = mine.some((ask) => ask.itemId === agent.itemId && ask.question === agent.question);
	const plain = shown ? agent : withoutQuestion(agent);
	if (mine.length) return { ...plain, state: 'needs-you' };
	if (plain.state !== 'needs-you') return plain;
	return { ...plain, state: agent.sessions > 0 ? 'working' : 'idle' };
}

function withoutQuestion(agent: HomeAgent): HomeAgent {
	const plain = { ...agent, question: null };
	delete plain.options;
	delete plain.confirm;
	return plain;
}
