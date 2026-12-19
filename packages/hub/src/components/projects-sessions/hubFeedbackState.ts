import { hubDockPage } from '../../utils/networking-security/hubDockPage';
import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackWidget.types';

/** @pure Whether the floating feedback trigger should mount for this route and session. */
export function hubFeedbackVisible(routeId: string | null, signedIn: boolean): boolean {
	return signedIn && hubDockPage(routeId);
}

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
