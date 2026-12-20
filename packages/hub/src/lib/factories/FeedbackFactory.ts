import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackSubmission.types';
import { buildFeedbackRequest } from '../../components/projects-sessions/hubFeedbackState';

function canonicalDraft(payload: FeedbackSubmission, id: string) {
	const normalized = {
		...payload,
		note: payload.note.replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n')
	};
	const request = buildFeedbackRequest(normalized, id);
	const body = JSON.parse(request.body) as { route: string; category: string; note: string };
	return { request, content: JSON.stringify([body.route, body.category, body.note]) };
}

function resolveDraft(
	pending: { content: string; id: string } | undefined,
	payload: FeedbackSubmission
) {
	const { request: preview, content } = canonicalDraft(payload, pending?.id ?? '');
	if (pending?.content === content) return { draft: pending, request: preview };
	const draft = { content, id: crypto.randomUUID() };
	return { draft, request: canonicalDraft(payload, draft.id).request };
}

/** One retry key per draft. Only a confirmed Tracker write clears it. */
export function feedbackSender(
	fetcher: typeof fetch = fetch,
	wait = () => new Promise((resolve) => setTimeout(resolve, 1250))
) {
	let pending: { content: string; id: string } | undefined;
	return async (payload: FeedbackSubmission) => {
		const { draft, request } = resolveDraft(pending, payload);
		pending = draft;
		const { url, ...init } = request;
		for (let attempt = 0; attempt < 8; attempt++) {
			const response = await fetcher(url, init);
			if (response.status === 201) {
				const body = (await response.json().catch(() => null)) as { received?: boolean } | null;
				if (body?.received === true) {
					if (draft === pending) pending = undefined;
					return;
				}
				break;
			}
			if (response.status !== 202) break;
			if (attempt < 7) await wait();
		}
		throw new Error('Feedback was not confirmed. Try again.');
	};
}

import type {
	HomeChatReceipt,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { prepareFeedback, feedbackResult } from './FeedbackServerFactory';

function confirmedNativeReceipt(
	message: Parameters<typeof feedbackResult>[0],
	result: HomeChatReceipt
) {
	return (
		feedbackResult(message, result).received &&
		typeof result.messageId === 'string' &&
		result.messageId.trim().length > 0
	);
}

/** One sender belongs to the native shell of one signed-in account. */
export function nativeFeedbackSender(
	send: SendHomeChat,
	receipt: (id: string) => Promise<HomeChatReceipt>,
	wait = () => new Promise((resolve) => setTimeout(resolve, 1250))
) {
	let pending: { content: string; id: string } | undefined;
	return async (payload: FeedbackSubmission) => {
		const { draft, request } = resolveDraft(pending, payload);
		const message = await prepareFeedback(JSON.parse(request.body), 'native');
		if (!message) throw new Error('Invalid feedback.');
		pending = draft;
		let result = await send(message);
		for (let i = 0; i < 8 && result.id === message.id && result.status === 'queued'; i++) {
			await wait();
			result = await receipt(message.id);
		}
		if (!confirmedNativeReceipt(message, result)) throw new Error('Feedback not confirmed.');
		if (pending === draft) pending = undefined;
	};
}
