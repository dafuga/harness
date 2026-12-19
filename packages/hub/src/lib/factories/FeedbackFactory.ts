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
