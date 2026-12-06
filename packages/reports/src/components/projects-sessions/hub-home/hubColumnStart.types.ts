// @harness-uid u_ad4mokrbuh
import type { BoardColumnId } from './hubHomeBoardView.types';

/** The board columns. */
export type StartColumnId = BoardColumnId;

/** What decides the column the iPhone board opens on. */
export interface StartColumnInput {
	/** Column remembered from the last visit, as stored text; null when none. */
	stored: string | null;
	/** When it was remembered, in milliseconds; null when unknown. */
	storedAt: number | null;
	counts: Record<StartColumnId, number>;
	/** Open questions waiting on Daniel. */
	needsYou: number;
	now: number;
}
