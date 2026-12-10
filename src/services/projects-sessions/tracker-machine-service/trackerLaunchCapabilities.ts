// @harness-uid u_5hr7siszzq
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type {
	TrackerCapabilitySubject,
	TrackerLaunchCapability
} from './trackerLaunchCapabilities.types';

export const trackerMuseKeyCapability: TrackerLaunchCapability = 'muse-key';

const museModelPattern = /(?:^|[\s,:;/])muse-[a-z0-9._-]+|\bember\b/i;
const emberTaskPattern = /\b(?:muse-(?:ember|spark)(?:-[a-z0-9._-]+)?|ember)\b/i;

/** True when this computer has a non-empty local Muse API key file. Never reads or logs its contents. */
export function hasLocalMuseKey(home: string = homedir()): boolean {
	try {
		const stats = statSync(join(home, '.config', 'muse', 'meta-api-key'));
		return stats.isFile() && stats.size > 0;
	} catch {
		return false;
	}
}

/** Capabilities advertised by this computer's Tracker launcher. */
export function localTrackerCapabilities(home: string = homedir()): TrackerLaunchCapability[] {
	return hasLocalMuseKey(home) ? [trackerMuseKeyCapability] : [];
}

/** True when the task's model, title, brief, or notes require the Muse API key (e.g. Ember). */
export function trackerRequiresMuseKey(item: TrackerCapabilitySubject): boolean {
	if (matchesAny([item.model, item.explicit_model], museModelPattern)) return true;
	const noteTexts = item.notes_log?.map((entry) => entry.text) ?? [];
	return matchesAny([item.title, item.notes, item.brief, ...noteTexts], emberTaskPattern);
}

/** Capabilities a computer must advertise before running this task. */
export function trackerRequiredCapabilities(
	item: TrackerCapabilitySubject
): TrackerLaunchCapability[] {
	return trackerRequiresMuseKey(item) ? [trackerMuseKeyCapability] : [];
}

/** True when a host advertises every capability required by a task. */
export function hostHasCapabilities(
	available: readonly string[] | null | undefined,
	required: readonly string[]
): boolean {
	return required.every((capability) => available?.includes(capability) === true);
}

/** Read note texts for an item from SQLite when the caller only has the base item row. */
export function itemNotesFromStore(
	database: SqliteDatabase,
	itemId?: string | null
): { text: string }[] {
	if (!itemId) return [];
	try {
		return database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all(itemId) as {
			text: string;
		}[];
	} catch {
		return [];
	}
}

/** Host-side admission hold when this computer lacks a capability required by the task. */
export function trackerCapabilityAdmissionHold(
	database: SqliteDatabase,
	item: TrackerCapabilitySubject,
	capabilities: () => readonly string[] = localTrackerCapabilities
): string | null {
	const subject = item.notes_log
		? item
		: { ...item, notes_log: itemNotesFromStore(database, item.id) };
	const required = trackerRequiredCapabilities(subject);
	if (!required.length || hostHasCapabilities(capabilities(), required)) return null;
	return 'this computer lacks the Muse key capability required for Ember tasks';
}

function matchesAny(values: readonly (string | null | undefined)[], pattern: RegExp): boolean {
	return values.some((value) => typeof value === 'string' && pattern.test(value));
}
