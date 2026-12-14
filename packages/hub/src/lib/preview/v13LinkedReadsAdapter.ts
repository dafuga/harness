// Live Reads v1 adapter backed by the real LinkedReadsService (encrypted device connection).
// Never falls back to POST /api/hub-home/chat or any cloud hub_* table API.
import type { LinkedOpenAsks, LinkedRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { HomeChatInput, HomeChatReceipt, HomeOpenAsk } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { LinkedReadsService } from '../../services/networking-security/LinkedReadsService';
import type { Connect } from '../../services/networking-security/LinkedReadsService.types';
import type { BrowserApi } from '../../utils/browserApi';
import { buildAnswerChatPayload, makeUuid } from './v12LiveContract';

export type { HomeChatInput, HomeChatReceipt, HomeOpenAsk, LinkedOpenAsks, LinkedRead };
export type LinkedReadErrorState = Exclude<LinkedRead<unknown>, { state: 'ready' }>['state'];
export type LinkedSendReceipt = HomeChatReceipt;
export type LinkedReadsClient = Pick<LinkedReadsService, 'openAsks' | 'send' | 'close'>;

/** Instantiate the real encrypted-device LinkedReadsService (fakes belong in tests only). */
export function createLinkedReadsClient(api: BrowserApi, actor: string, create?: Connect): LinkedReadsService {
	return new LinkedReadsService(api, actor, create);
}

export const LINKED_READ_MESSAGES: Record<LinkedReadErrorState, { message: string; retryable: boolean }> = {
	'not-connected': { message: 'Not connected here yet', retryable: false },
	'none-linked': { message: 'Link your Mac to see these', retryable: false },
	'list-unreadable': { message: 'Your computers could not be checked. Try again.', retryable: true },
	'no-answer': { message: 'No linked Mac answered. Try again.', retryable: true },
	'update-app': { message: 'Update the Harness app on your Mac', retryable: false },
	'update-page': { message: 'Reload this page to get the latest Hub.', retryable: false },
	'tracker-unreadable': { message: 'Your Mac could not read the Tracker. Try again.', retryable: true }
};

export function describeLinkedReadState(result: LinkedRead<unknown>): { state: LinkedReadErrorState; message: string; retryable: boolean } | null {
	if (result.state === 'ready') return null;
	return { state: result.state, ...LINKED_READ_MESSAGES[result.state] };
}

export function formatLinkedUnreadable(unreadable: number, isDetail = false): string | null {
	const count = Number.isFinite(unreadable) ? Math.max(0, Math.floor(unreadable)) : 0;
	if (count <= 0) return null;
	if (isDetail) return 'This question cannot be shown here.';
	return count === 1 ? '1 question could not be shown' : `${count} questions could not be shown`;
}

export function mapLinkedOpenAsksList(result: LinkedRead<LinkedOpenAsks>) {
	if (result.state !== 'ready') {
		return { ready: false as const, error: describeLinkedReadState(result)!, asks: [] as HomeOpenAsk[], total: 0, unreadable: 0, partialComputers: false, unreadableNotice: null as string | null };
	}
	const { asks, total, unreadable, readAt } = result.value;
	return {
		ready: true as const,
		error: null,
		asks,
		total,
		unreadable,
		readAt,
		partialComputers: result.answered < result.linked,
		unreadableNotice: formatLinkedUnreadable(unreadable, false)
	};
}

function resolveMissingAskMessage(unreadable: number): string {
	if (unreadable > 0) return formatLinkedUnreadable(unreadable, true) ?? 'This question cannot be shown here.';
	return 'This question is no longer open.';
}

export function mapLinkedOpenAskDetail(result: LinkedRead<LinkedOpenAsks>, itemId: string) {
	if (result.state !== 'ready') {
		return { ready: false as const, error: describeLinkedReadState(result)!, ask: null as HomeOpenAsk | null, notFoundMessage: null as string | null, partialComputers: false };
	}
	const want = itemId.trim();
	const ask = result.value.asks.find((a) => a.itemId === want) ?? null;
	const notFoundMessage = ask ? null : resolveMissingAskMessage(result.value.unreadable);
	return {
		ready: true as const,
		error: null,
		ask,
		notFoundMessage,
		partialComputers: result.answered < result.linked
	};
}

function hasAskIdentity(
	ask: Pick<HomeOpenAsk, 'agentId' | 'itemId' | 'question' | 'confirm'> | null | undefined
): ask is Pick<HomeOpenAsk, 'agentId' | 'itemId' | 'question' | 'confirm'> {
	return Boolean(ask && ask.agentId && ask.itemId && ask.question);
}

export function buildFreeTextAnswerPayload(
	ask: Pick<HomeOpenAsk, 'agentId' | 'itemId' | 'question' | 'confirm'> | null | undefined,
	rawText: string,
	confirmed?: boolean,
	id = makeUuid()
) {
	if (!hasAskIdentity(ask)) return null;
	const text = rawText.trim();
	if (!text) return null;
	const confirmField = ask.confirm && confirmed ? { confirmed: true as const } : {};
	return {
		id,
		agentId: ask.agentId,
		itemId: ask.itemId,
		kind: 'answer' as const,
		question: ask.question,
		text,
		...confirmField
	};
}

export type LinkedSendResult =
	| { ok: true; status: 'sent'; id: string; message: string; keepDraft: false }
	| { ok: false; status: 'refused' | 'unconfirmed' | 'not-sent' | 'invalid'; id?: string; message: string; keepDraft: true };

export async function sendLinkedAskAnswer(
	client: Pick<LinkedReadsClient, 'send'>,
	ask: HomeOpenAsk | null | undefined,
	input: { optionIndex?: number; freeText?: string; confirmed?: boolean; id?: string }
): Promise<LinkedSendResult> {
	const payload =
		typeof input.optionIndex === 'number'
			? buildAnswerChatPayload(ask, input.optionIndex, input.confirmed, input.id)
			: buildFreeTextAnswerPayload(ask, input.freeText ?? '', input.confirmed, input.id);
	if (!payload) return { ok: false, status: 'invalid', message: 'Missing question or answer text.', keepDraft: true };
	const receipt = await client.send(payload as HomeChatInput);
	if (!receipt) {
		return { ok: false, status: 'not-sent', id: payload.id, message: 'Not sent — no connected computer showed this question.', keepDraft: true };
	}
	if (receipt.status === 'sent') {
		return { ok: true, status: 'sent', id: receipt.id, message: 'Sent.', keepDraft: false };
	}
	if (receipt.status === 'unconfirmed') {
		return { ok: false, status: 'unconfirmed', id: receipt.id, message: 'Could not confirm delivery — check Needs you before sending again.', keepDraft: true };
	}
	return { ok: false, status: 'refused', id: receipt.id, message: 'Not delivered.', keepDraft: true };
}

export function buildLinkedChiefMessagePayload(rawText: string, id = makeUuid()) {
	const text = rawText.trim();
	if (!text || text.length > 2000) return null;
	return {
		id,
		agentId: 'cos' as const,
		itemId: 'cos' as const,
		kind: 'message' as const,
		question: null,
		text
	};
}

export async function sendLinkedChiefMessage(
	client: Pick<LinkedReadsClient, 'send'>,
	input: { text: string; id?: string }
): Promise<LinkedSendResult> {
	const payload = buildLinkedChiefMessagePayload(input.text, input.id);
	if (!payload) return { ok: false, status: 'invalid', message: 'Message cannot be empty.', keepDraft: true };
	const receipt = await client.send(payload as HomeChatInput);
	if (!receipt) {
		return { ok: false, status: 'not-sent', id: payload.id, message: 'Not sent: no connection. Your message is kept.', keepDraft: true };
	}
	if (receipt.status === 'sent') {
		return { ok: true, status: 'sent', id: receipt.id, message: 'Sent.', keepDraft: false };
	}
	if (receipt.status === 'unconfirmed') {
		return { ok: false, status: 'unconfirmed', id: receipt.id, message: 'Could not confirm delivery. Your message is kept.', keepDraft: true };
	}
	return { ok: false, status: 'refused', id: receipt.id, message: 'Not sent: your Mac has not answered recently. Your message is kept.', keepDraft: true };
}

const FORBIDDEN_CLOUD_LIVE_PATHS = [
	/^\/api\/hub-home\/chat(?:$|\?)/,
	/^\/api\/sync\/hub-tables(?:$|\?)/,
	/^\/api\/hub_/,
	/^\/api\/(?:needs-you|tasks|reminders|agents|scheduled|plans)(?:$|\/|\?)/
];

export function findForbiddenCloudLiveRequests(urls: string[]): string[] {
	return urls.filter((raw) => {
		const path = raw.startsWith('http') ? new URL(raw).pathname + new URL(raw).search : raw;
		return FORBIDDEN_CLOUD_LIVE_PATHS.some((re) => re.test(path));
	});
}
