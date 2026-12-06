// @harness-uid u_xba7ieg4je
import type { TrackerItem } from '../TrackerItemReadRepository.types';
import type { StoredTrackerCallback } from './serializeTrackerItem.types';
import { TrackerItemReadError } from './TrackerItemReadError';

/** The callback's public shape: its target kind and node, never the stored command or URL. */
export function publicCallback(raw: string | null): TrackerItem['callback'] {
	if (!raw) return null;
	let callback: StoredTrackerCallback | null;
	try {
		callback = JSON.parse(raw);
	} catch {
		// Native JSON errors can contain part of the stored command or URL.
		throw new TrackerItemReadError('Invalid Tracker callback metadata', 500);
	}
	if (!callback) return null;
	return { target: callback.url ? webhookLabel(callback.url) : 'command', node: callback.node };
}

function webhookLabel(url: string): string {
	try {
		return `webhook ${new URL(url).host}`;
	} catch {
		return 'webhook';
	}
}
