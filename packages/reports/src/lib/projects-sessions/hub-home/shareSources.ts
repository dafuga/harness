// @harness-uid u_hbkhr2fveb
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import type { SharedSources } from './shareSources.types';

/**
 * One full Tracker read for every request of the next moments. The full list is tens of megabytes
 * and holds up the Tracker, so it is read again only when it has aged or something was sent. It is
 * kept in memory only, and let go as soon as it has aged. A failed read is never kept.
 */
export function shareSources(
	read: () => Promise<TrackerSources | null>,
	{ keepMs = 30_000 } = {}
): SharedSources {
	let held: Promise<TrackerSources | null> | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const expire = () => {
		clearTimeout(timer);
		held = undefined;
	};
	const start = () => {
		const current = read().catch(() => null);
		held = current;
		void current.then((sources) => {
			if (held !== current) return;
			if (!sources) return expire();
			timer = setTimeout(expire, keepMs);
			(timer as { unref?: () => void }).unref?.();
		});
		return current;
	};
	return { read: () => held ?? start(), expire };
}
