// @harness-uid u_nmh5njeszi
import { MockXFeedAdapter } from '../MockXFeedAdapter';
import { XFeedError } from '../../../services/agents-providers/x-feed-service/XFeedError';
import { xFeedMockCases } from '../../../services/agents-providers/x-feed-service/mockXFeed';
import type { CreateXFeedProviderOptions } from './createXFeedProvider.types';
import type {
	XFeedMockCase,
	XFeedProvider
} from '../../../services/agents-providers/x-feed-service/xFeed.types';

/**
 * Selects the mock or live X feed provider behind `XFeedProvider`.
 * Refuses mock mode in production and never constructs a live provider while mocked.
 */
export function createXFeedProvider(
	env: Readonly<Record<string, string | undefined>>,
	options: CreateXFeedProviderOptions = {}
): XFeedProvider {
	const mockEnabled = env.HARNESS_X_FEED_MOCK === '1';
	const production = env.NODE_ENV === 'production' || env.HARNESS_ENV === 'production';
	if (mockEnabled) {
		if (production) throw new XFeedError('mock-forbidden', 'X feed is unavailable.');
		const mockCase = resolveMockCase(env.HARNESS_X_FEED_MOCK_CASE);
		(options.log ?? console.error)('MOCK X feed enabled');
		return new MockXFeedAdapter({ mockCase });
	}
	if (options.createLiveProvider) return options.createLiveProvider();
	throw new XFeedError('unavailable', 'X feed is unavailable.');
}

function resolveMockCase(value: string | undefined): XFeedMockCase {
	if (!value) return 'ok';
	const matched = xFeedMockCases.find((candidate) => candidate === value);
	if (!matched) {
		throw new XFeedError('invalid-argument', `Unknown X feed mock case: ${value}`);
	}
	return matched;
}
