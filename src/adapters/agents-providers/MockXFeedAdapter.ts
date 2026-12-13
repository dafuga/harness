// @harness-uid u_zikyju3vra
import { mockXFeed } from '../../services/agents-providers/x-feed-service/mockXFeed';
import type {
	XFeedProvider,
	XFeedReadableSource
} from '../../services/agents-providers/x-feed-service/xFeed.types';
import type { MockXFeedAdapterOptions } from './MockXFeedAdapter.types';

/** Deterministic, network-free X feed provider backed by static fixture data. */
export class MockXFeedAdapter implements XFeedProvider {
	readonly mock = true;

	constructor(private readonly options: MockXFeedAdapterOptions = {}) {}

	async readFeed(source: XFeedReadableSource, now: Date): Promise<unknown> {
		return mockXFeed(source, this.options.mockCase ?? 'ok', now);
	}
}
