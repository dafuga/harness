import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { fail } from '@sveltejs/kit';
import {
	XFeedService,
	xFeedSource
} from '../../../../../src/services/agents-providers/XFeedService';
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
		return { snapshot: await new XFeedService({ development: dev, mock }).read(source) };
	}
};
