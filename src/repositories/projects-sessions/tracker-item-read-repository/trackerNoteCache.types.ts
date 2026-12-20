// @harness-uid u_xba7ieg4je
import type { TrackerItem } from '../TrackerItemReadRepository.types';

export type TrackerNoteEntry = TrackerItem['notes_log'][number];

export type CachedTrackerNotes = {
	count: number;
	hlc: string | null;
	entries: TrackerNoteEntry[];
};

export type TrackerNoteReader = {
	read(itemId: string): TrackerNoteEntry[];
};
