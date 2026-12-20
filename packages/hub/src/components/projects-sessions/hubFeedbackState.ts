import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackSubmission.types';

/** @pure Builds the POST request payload for the Hub feedback endpoint. */
export function buildFeedbackRequest(
	payload: FeedbackSubmission,
	id: string = crypto.randomUUID()
): {
	url: string;
	method: 'POST';
	headers: Record<string, string>;
	body: string;
} {
	return {
		url: '/api/feedback',
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			id,
			note: payload.note.trim(),
			category: payload.category,
			route: '/' + (payload.route.split(/[?#]/)[0].split('/')[1] || '')
		})
	};
}
