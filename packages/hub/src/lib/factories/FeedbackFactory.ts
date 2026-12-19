import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackWidget.types';
import { buildFeedbackRequest } from '../../components/projects-sessions/hubFeedbackState';

/** One retry key per draft. Only a confirmed Tracker write clears it. */
export function feedbackSender(
	fetcher: typeof fetch = fetch,
	wait = () => new Promise((resolve) => setTimeout(resolve, 1250))
) {
	let pending: { content: string; id: string } | undefined;
	return async (payload: FeedbackSubmission) => {
		const content = JSON.stringify([payload.route, payload.category, payload.note.trim()]);
		if (pending?.content !== content) pending = { content, id: crypto.randomUUID() };
		const draft = pending;
		const { url, ...init } = buildFeedbackRequest(payload, draft.id);
		for (let attempt = 0; attempt < 8; attempt++) {
			const response = await fetcher(url, init);
			if (
				response.status === 201 &&
				((await response.json()) as { received?: boolean })?.received === true
			) {
				if (draft === pending) pending = undefined;
				return;
			}
			if (response.status !== 202) break;
			await wait();
		}
		throw new Error('Feedback was not confirmed. Try again.');
	};
}

import type {
	HomeChatReceipt,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { prepareFeedback, feedbackResult } from './FeedbackServerFactory';

/** One sender belongs to the native shell of one signed-in account. */
export function nativeFeedbackSender(
	send: SendHomeChat,
	receipt: (id: string) => Promise<HomeChatReceipt>,
	wait = () => new Promise((resolve) => setTimeout(resolve, 1250))
) {
	let pending: { content: string; id: string } | undefined;
	return async (payload: FeedbackSubmission) => {
		const content = JSON.stringify([payload.route, payload.category, payload.note.trim()]);
		if (pending?.content !== content) pending = { content, id: crypto.randomUUID() };
		const draft = pending;
		const { body } = buildFeedbackRequest(payload, draft.id);
		const message = await prepareFeedback(JSON.parse(body), 'native');
		if (!message) throw new Error('Invalid feedback.');
		let result = await send(message);
		for (let i = 0; i < 8 && result.id === message.id && result.status === 'queued'; i++) {
			await wait();
			result = await receipt(message.id);
		}
		if (!feedbackResult(message, result).received) throw new Error('Feedback not confirmed.');
		if (pending === draft) pending = undefined;
	};
}
