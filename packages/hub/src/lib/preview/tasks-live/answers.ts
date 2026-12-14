import { executeReadOpenAsks } from '../../../../../../output/built-factories/ReadOpenAsksLinked/steps/read-open-asks/read-open-asks';
import { executeSubmitAnswerLinked } from '../../../../../../output/built-factories/SubmitAnswerLinked/steps/submit-answer-linked/submit-answer-linked';
import type {
	HomeChatInput,
	HomeOpenAsk
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { TasksClient } from './index';
import type { ReadError } from './taskViews';

type AnswerError = ReadError | 'stale' | 'unreadable' | 'unavailable' | 'invalid';
interface Draft {
	ask: HomeOpenAsk;
	message: HomeChatInput;
	phase: 'pending' | 'sending' | 'sent' | 'refused' | 'unconfirmed';
	error?: AnswerError;
}

function optionNumber(choice: number | string) {
	return typeof choice === 'number' && Number.isInteger(choice) && choice >= 0
		? choice + 1
		: undefined;
}

function locked(previous: Draft | undefined, ask: HomeOpenAsk) {
	if (!previous) return false;
	if (previous.phase === 'sent') return JSON.stringify(previous.ask) === JSON.stringify(ask);
	return previous.phase === 'sending' || previous.phase === 'unconfirmed';
}

function snapshot(draft: Draft) {
	const { itemId, option, text } = draft.message;
	return {
		itemId,
		option,
		text,
		label: text,
		phase: draft.phase,
		error: draft.error,
		confirm: draft.ask.confirm
	};
}

function prepare(source: HomeOpenAsk, choice: number | string, id: string): Draft {
	const ask: HomeOpenAsk = JSON.parse(JSON.stringify(source));
	const { itemId, agentId, question } = ask;
	const option = optionNumber(choice);
	const text = typeof choice === 'string' ? choice : (ask.options[choice]?.label ?? '');
	const message: HomeChatInput = {
		id,
		itemId,
		agentId,
		question,
		kind: 'answer',
		text,
		...(option ? { option } : {})
	};
	if (!text.trim() || (ask.confirm && !option))
		return { ask, message, phase: 'refused', error: 'invalid' };
	return { ask, message, phase: 'pending' };
}

async function preflight(client: TasksClient, ask: HomeOpenAsk): Promise<AnswerError | undefined> {
	const read = await executeReadOpenAsks(client);
	if (read.state !== 'ready') return read.state;
	const matches = read.value.asks.filter((entry) => entry.itemId === ask.itemId);
	if (!matches.length && read.value.unreadable) return 'unreadable';
	if (matches.length !== 1 || JSON.stringify(matches[0]) !== JSON.stringify(ask)) return 'stale';
}

async function deliver(client: TasksClient, draft: Draft, valid: () => boolean) {
	draft.phase = 'sending';
	draft.error = undefined;
	let attempted = false;
	try {
		const error = await preflight(client, draft.ask);
		if (!valid()) return;
		if (error) {
			draft.phase = 'refused';
			draft.error = error;
			return;
		}
		attempted = true;
		const receipt = await executeSubmitAnswerLinked(draft.message, draft.ask, client);
		if (!valid()) return;
		if (!receipt) {
			draft.phase = 'refused';
			draft.error = 'unavailable';
			return;
		}
		if (receipt.id !== draft.message.id || receipt.status === 'queued') {
			draft.phase = 'unconfirmed';
			return;
		}
		draft.phase = receipt.status;
	} catch {
		draft.phase = attempted ? 'unconfirmed' : 'refused';
		if (!attempted) draft.error = 'no-answer';
	}
}

/** Submit stages a sensitive tap. Only the separate visible confirmation action calls confirm. */
export function createAnswers(client: TasksClient, newId: () => string) {
	const drafts = new Map<string, Draft>();
	let active = true;
	function send(draft: Draft) {
		return deliver(client, draft, () => active && drafts.get(draft.ask.itemId) === draft);
	}
	async function submit(ask: HomeOpenAsk, choice: number | string) {
		if (!active) return;
		if (locked(drafts.get(ask.itemId), ask)) return;
		const draft = prepare(ask, choice, newId());
		drafts.set(ask.itemId, draft);
		if (!ask.confirm && !draft.error) await send(draft);
	}
	async function confirm(itemId: string) {
		const draft = drafts.get(itemId);
		if (draft?.phase !== 'pending' || !draft.ask.confirm || !draft.message.option) return;
		draft.message.confirmed = true;
		await send(draft);
	}
	async function retry(itemId: string) {
		const draft = drafts.get(itemId);
		if (!draft || draft.error === 'invalid' || !['refused', 'unconfirmed'].includes(draft.phase))
			return;
		if (draft.ask.confirm) {
			draft.phase = 'pending';
			delete draft.message.confirmed;
			return;
		}
		await send(draft);
	}
	function get(itemId: string) {
		const draft = drafts.get(itemId);
		return draft && snapshot(draft);
	}
	function cancel(itemId: string) {
		if (drafts.get(itemId)?.phase === 'pending') drafts.delete(itemId);
	}
	return {
		submit,
		confirm,
		retry,
		get,
		cancel,
		clear() {
			active = false;
			drafts.clear();
		}
	};
}
