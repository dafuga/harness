import { scheduleTarget } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type {
	HomeAgent,
	HomeChatInput,
	HomeOpenAsk,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
export function matchesHome(message: HomeChatInput, snapshot: OwnerHomeSnapshot) {
	return scheduleTarget(snapshot, message) ?? matchesCurrentItem(message, snapshot);
}

function matchesCurrentItem(message: HomeChatInput, snapshot: OwnerHomeSnapshot) {
	if (message.taskVersion || message.kind === 'task-create') return false; // Requires a direct, live Tracker connection.
	const agent = snapshot.agents.find((entry) => entry.id === message.agentId);
	if (message.kind === 'message') return matchesMessageTarget(message, agent);
	if (message.kind === 'note') return agent?.itemId === message.itemId;
	const ask = answerTarget(message, snapshot.openAsks, agent);
	if (!ask || ask.question !== message.question) return false;
	return message.option === undefined || matchesChosenOption(message, ask);
}

function answerTarget(message: HomeChatInput, asks?: HomeOpenAsk[], agent?: HomeAgent) {
	if (asks)
		return asks.find(
			(entry) => entry.agentId === message.agentId && entry.itemId === message.itemId
		);
	return agent?.itemId === message.itemId ? agent : undefined;
}

/** Chief of Staff is always reachable; a session message names the live run it was shown. */
function matchesMessageTarget(message: HomeChatInput, agent: HomeAgent | undefined) {
	if (message.agentId === 'cos') return true;
	return Boolean(agent?.runId) && agent?.itemId === message.itemId && agent.runId === message.runId;
}

function matchesChosenOption(message: HomeChatInput, ask: HomeAgent | HomeOpenAsk) {
	const chosen = ask.options?.[(message.option ?? 0) - 1];
	if (!chosen || message.text !== chosen.label) return false;
	return !ask.confirm || message.confirmed === true;
}
