// @harness-uid u_wbg5fu643y
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { trackerMuseAuthPath } from './trackerMuseKeyPath';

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

function hasNonEmptyFile(path: string): boolean {
	try {
		if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return false;
		return readFileSync(path, 'utf8').trim().length > 0;
	} catch {
		return false;
	}
}

/** True when local Muse credentials exist on this computer (account login or API key). */
export function hasLocalMuseKey(keyPath?: string): boolean {
	if (keyPath) return hasNonEmptyFile(keyPath);
	return hasNonEmptyFile(trackerMuseAuthPath()) || hasNonEmptyFile(defaultMuseKeyPath());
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
