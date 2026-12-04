// @harness-uid u_ad4mokrbuh
import type { StartColumnId, StartColumnInput } from './hubColumnStart.types';

const COLUMN_IDS: readonly StartColumnId[] = ['needs', 'todo', 'progress', 'waiting', 'done'];
const OPEN_ORDER: readonly StartColumnId[] = ['progress', 'waiting', 'todo', 'done'];
const RECENT_WINDOW_MS = 43_200_000;

function countOf(input: StartColumnInput, column: StartColumnId): number {
	const value = input.counts[column];
	return Number.isFinite(value) ? value : 0;
}

function isKnownColumn(stored: string | null): stored is StartColumnId {
	return COLUMN_IDS.some((id) => id === stored);
}

function isRecent(input: StartColumnInput): boolean {
	const { storedAt } = input;
	if (storedAt === null || !Number.isFinite(storedAt)) return false;
	const age = input.now - storedAt;
	return age >= 0 && age <= RECENT_WINDOW_MS;
}

/** @pure The column a phone's board opens on. */
export function startColumn(input: StartColumnInput): StartColumnId {
	if (input.needsYou > 0) return 'needs';
	const { stored } = input;
	if (isKnownColumn(stored) && isRecent(input) && countOf(input, stored) > 0) {
		return stored;
	}
	const busy = OPEN_ORDER.find((column) => countOf(input, column) > 0);
	return busy ?? 'progress';
}
