import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { fail } from '@sveltejs/kit';
import {
	XFeedService,
	xFeedSource
} from '../../../../../src/services/agents-providers/XFeedService';
import { xFeedMockCases } from '../../../../../src/services/agents-providers/x-feed-service/mockXFeed';

function mockEnabled(): boolean {
	return dev && env.HARNESS_X_FEED_MOCK === '1';
}

/** Loads X feed route metadata with private no-store headers. */
export function loadXFeedRoute(setHeaders: (headers: Record<string, string>) => void): {
	mock: boolean;
} {
	setHeaders({ 'cache-control': 'private, no-store' });
	return { mock: mockEnabled() };
}

/** Handles X feed form submission through XFeedService. */
export async function submitXFeedAction(request: Request) {
	const mock = mockEnabled();
	if (!mock) return fail(403, { error: 'X feed is unavailable.' });
	const form = await request.formData();
	const source = xFeedSource({ source: form.get('source') });
	if (!source) return fail(400, { error: 'Choose an X feed.' });
	const mockCase = xFeedMockCases.find((value) => value === env.HARNESS_X_FEED_MOCK_CASE);
	const reader = new XFeedService({ development: dev, mock, mockCase });
	try {
		return { snapshot: await reader.read(source) };
	} catch (error) {
		return fail(502, {
			error: error instanceof Error ? error.message : 'X feed is unavailable.'
		});
	}
}
