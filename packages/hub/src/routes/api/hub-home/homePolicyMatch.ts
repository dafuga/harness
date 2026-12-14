import type {
	HomeAgent,
	HomeChatInput,
	HomeOpenAsk,
	HomeReminder,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { askIdentityKey } from '$reports/lib/projects-sessions/hub-home/homeChatInput';

export type MatchResult = { ok: true; askKey?: string } | { ok: false; reason?: string; message?: string };

export function evaluateHomeMatch(message: HomeChatInput, snapshot: OwnerHomeSnapshot): MatchResult {
	if (message.armed) {
		return matchesListedReminder(message, snapshot.reminders) ? { ok: true } : { ok: false };
	}
	return evaluateCurrentItem(message, snapshot);
}

/** A reminder tap must name a listed reminder at the time it is still armed for. */
function matchesListedReminder(message: HomeChatInput, reminders: HomeReminder[] = []) {
	return reminders.some((entry) => entry.itemId === message.itemId && entry.at === message.armed);
}

function evaluateCurrentItem(message: HomeChatInput, snapshot: OwnerHomeSnapshot): MatchResult {
	const agent = snapshot.agents.find((entry) => entry.id === message.agentId);
	if (message.kind === 'message') return matchesMessageTarget(message, agent) ? { ok: true } : { ok: false };
	if (message.kind === 'note') return agent?.itemId === message.itemId ? { ok: true } : { ok: false };
	const ask = answerTarget(message, snapshot.openAsks, agent);
	if (!ask) return { ok: false, reason: 'question-closed', message: 'This question is no longer open.' };
	if (typeof ask.question !== 'string' || ask.question !== message.question) {
		return { ok: false, reason: 'question-changed', message: 'This question has changed.' };
	}
	if (ask.confirm && message.confirmed !== true) {
		return { ok: false, reason: 'confirm-required', message: 'Confirmation is required before sending this answer.' };
	}
	if (message.option !== undefined && !matchesChosenOption(message, ask)) {
		return { ok: false, reason: 'invalid-option', message: 'The selected option is not valid for this question.' };
	}
	const askKey = askIdentityKey({
		agentId: message.agentId,
		itemId: message.itemId,
		question: ask.question,
		since: ask.since,
		options: ask.options
	});
	return { ok: true, askKey };
}

function answerTarget(message: HomeChatInput, asks?: HomeOpenAsk[], agent?: HomeAgent) {
	if (asks) return asks.find((entry) => entry.agentId === message.agentId && entry.itemId === message.itemId);
	return agent?.itemId === message.itemId ? agent : undefined;
}

/** Chief of Staff is always reachable; a session message names the live run it was shown. */
function matchesMessageTarget(message: HomeChatInput, agent: HomeAgent | undefined) {
	if (message.agentId === 'cos') return true;
	return Boolean(agent?.runId) && agent?.itemId === message.itemId && agent.runId === message.runId;
}

/** A tap must name a real option of the open ask, and a deploy, money or secret ask must be confirmed. */
function matchesChosenOption(message: HomeChatInput, ask: HomeAgent | HomeOpenAsk) {
	const chosen = ask.options?.[(message.option ?? 0) - 1];
	if (!chosen || message.text !== chosen.label) return false;
	return !ask.confirm || message.confirmed === true;
}
