import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig
} from '../PrivateBrowserStreamService.types';

const everyMs = 1_000;
const silenceMs = 15_000;

/**
 * A phone that lost its network may never say goodbye. Ends the control of a connection that is
 * silent or no longer approved. Returns how to stop watching.
 */
export function watchSilence(
	config: PrivateBrowserStreamConfig,
	open: ReadonlySet<PrivateBrowserHolder>,
	drop: (at: PrivateBrowserHolder) => Promise<void>
): () => void {
	let timer: ReturnType<typeof setTimeout>;
	const look = () => {
		const oldest = Date.now() - (config.silenceMs ?? silenceMs);
		for (const at of open)
			if (at.lease !== undefined && (at.seen < oldest || !config.approved(at.deviceId)))
				void drop(at);
		timer = setTimeout(look, everyMs);
		timer.unref();
	};
	look();
	return () => clearTimeout(timer);
}
