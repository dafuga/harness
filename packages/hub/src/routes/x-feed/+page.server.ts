// @harness-uid u_ecafzntay4
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { fail } from '@sveltejs/kit';
import {
	XFeedService,
	xFeedSource
} from '../../../../../src/services/agents-providers/XFeedService';
import { xFeedMockCases } from '../../../../../src/services/agents-providers/x-feed-service/xFeed.types';
import type { Actions, PageServerLoad } from './$types';

function mockEnabled(): boolean {
	return dev && env.HARNESS_X_FEED_MOCK === '1';
}

export const load: PageServerLoad = ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	return { mock: mockEnabled() };
};

export const actions: Actions = {
	default: async ({ request }) => {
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
};
