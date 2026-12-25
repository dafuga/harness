import type {
	PrivateBrowserStreamSession,
	PrivateBrowserView
} from '../../../services/execution-runtimes/PrivateBrowserStreamService.types';
import type { ViewerSessionParts } from './createViewerStream.types';

/** What viewers see of the locked profile's session, and what they may do to it. */
export function viewerSessionOf({ gate, profile, browser }: ViewerSessionParts) {
	let asked: { after?: string } | undefined;
	const lock = () => gate.pause(() => profile.close());
	const session: PrivateBrowserStreamSession = {
		phase() {
			if (profile.unlocked()) return 'open';
			return profile.opening() ? 'approval' : 'ended';
		},
		closed: () => profile.lockedBy(),
		need: () => asked !== undefined && asked.after === gate.receipt()?.requestId,
		async renew() {
			// When the browser is gone already, the full one is the safer choice.
			const open = await browser.browser().catch(() => 'light' as const);
			await lock();
			await profile.open(open === 'light' ? 'full' : 'light');
		},
		async end() {
			await lock();
			const { reason } = await profile.status();
			return reason !== 'unsaved' && reason !== 'stopped';
		}
	};
	return {
		session,
		/** The agent cannot go on alone. It stays asked until a person had control. */
		ask(): boolean {
			if (gate.status() !== 'ready' || !profile.unlocked()) return false;
			asked = { after: gate.receipt()?.requestId };
			return true;
		},
		opened: () => void (asked = undefined)
	};
}

/** The same page, and a look at the container whenever it does not answer. */
export function watchedView(view: PrivateBrowserView, gone: () => void): PrivateBrowserView {
	const watched = async <T>(answer: Promise<T>): Promise<T> => {
		try {
			return await answer;
		} catch (error) {
			gone();
			throw error;
		}
	};
	return {
		frame: (after) => watched(view.frame(after)),
		status: () => watched(view.status()),
		size: (size) => watched(view.size(size)),
		input: (page, event) => watched(view.input(page, event))
	};
}
