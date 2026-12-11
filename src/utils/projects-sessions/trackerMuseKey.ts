// @harness-uid u_wbg5fu643y
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const trackerMuseKeyHold = 'Tracker host does not have the Muse API key';

const museModelPattern = /\b(?:muse-[a-z0-9]|ember)\b/i;
const museBriefPattern = /\b(?:muse-(?:ember|spark)\b|ember\b|muse(?:\s+api)?\s+key\b)/i;

export interface TrackerMuseTaskLike {
	title?: string | null;
	notes?: string | null;
	brief?: string | null;
	model?: string | null;
	explicit_model?: string | null;
}

/** Default 0600 Muse API key path (`~/.config/muse/meta-api-key`). Never log or return its contents. */
export function defaultMuseKeyPath(home: string = homedir()): string {
	return join(home, '.config', 'muse', 'meta-api-key');
}

/** True when a non-empty local Muse API key file exists on this computer. */
export function hasLocalMuseKey(keyPath: string = defaultMuseKeyPath()): boolean {
	try {
		if (!statSync(keyPath, { throwIfNoEntry: false })?.isFile()) return false;
		return readFileSync(keyPath, 'utf8').trim().length > 0;
	} catch {
		return false;
	}
}

/** True when a task's model or brief requires the Muse API key (e.g. Ember / `muse-ember-*`). */
export function trackerTaskNeedsMuseKey(item: TrackerMuseTaskLike): boolean {
	const modelText = [item.model, item.explicit_model].filter(Boolean).join(' ');
	if (modelText && museModelPattern.test(modelText)) return true;
	const briefText = [item.title, item.notes, item.brief].filter(Boolean).join('\n');
	return Boolean(briefText) && museBriefPattern.test(briefText);
}

/** Admission hold when the task needs the Muse API key and this computer does not have it. */
export function trackerMuseKeyAdmissionHold(item: TrackerMuseTaskLike): string | null {
	return trackerTaskNeedsMuseKey(item) && !hasLocalMuseKey() ? trackerMuseKeyHold : null;
}
