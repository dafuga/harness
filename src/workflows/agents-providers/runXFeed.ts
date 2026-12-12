// @harness-uid u_wqj4w5kpog
import { createXFeedProvider } from '../../adapters/agents-providers/x-feed-adapter/createXFeedProvider';
import { XFeedService } from '../../services/agents-providers/XFeedService';
import { XFeedError } from '../../services/agents-providers/x-feed-service/XFeedError';
import type { XFeedSnapshot } from '../../services/agents-providers/x-feed-service/xFeed.types';
import type { RunXFeedOptions } from './runXFeed.types';

/** Runs a read-only X feed fetch via the configured `XFeedProvider` and formats output. */
export async function runXFeed(options: RunXFeedOptions): Promise<number> {
	const env = options.env ?? process.env;
	const stdout = options.stdout ?? console.log;
	const stderr = options.stderr ?? console.error;
	let mockProvider = false;
	try {
		const provider = createXFeedProvider(env, { log: stderr });
		mockProvider = provider.mock;
		const service = new XFeedService({ provider, now: options.now, log: stderr });
		const snapshot = await service.read({
			source: options.source,
			fresh: options.fresh,
			since: options.since,
			limit: options.limit
		});
		stdout(options.json ? JSON.stringify(snapshot, null, 2) : formatText(snapshot));
		return 0;
	} catch (error) {
		if (!options.json) throw error;
		const code = error instanceof XFeedError ? error.code : 'unavailable';
		const message = error instanceof Error ? error.message : 'X feed is unavailable.';
		stdout(
			JSON.stringify(
				{ ok: false, ...(mockProvider ? { mock: true } : {}), error: { code, message } },
				null,
				2
			)
		);
		return 1;
	}
}

function formatText(snapshot: XFeedSnapshot): string {
	const cached = snapshot.cached ? ' [cached ' + snapshot.fetchedAt + ']' : '';
	const badge = snapshot.mock ? ' [MOCK]' : cached;
	const header = `X feed (${snapshot.source})${badge}: ${snapshot.posts.length} post(s)`;
	if (!snapshot.posts.length) return header;
	const lines = snapshot.posts.map(
		(post) =>
			`- @${post.author} (${post.time}): ${post.text} [${post.link}] (likes: ${post.counts.likes}, reposts: ${post.counts.reposts}, replies: ${post.counts.replies})`
	);
	return [header, ...lines].join('\n');
}
