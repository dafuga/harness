// @harness-uid u_kw7hf3onif
import type { Drawn } from './designFromReferences.types';
import type { DrawSources, SourceAsk } from './designDrawSources.types';
import type { DrawSession } from './designReferenceDrawing.types';
import type { DrawnBoard } from './designPageDraw.types';
import type { CheckRound } from './designSelfCheck.types';

export interface RoundsAsk {
	root: string;
	canvasRoot: string;
	canvas: string;
	name: string;
	target: string;
	compare: boolean;
	session: DrawSession;
	sources: SourceAsk;
}

export interface RoundsState {
	sources: DrawSources;
	drawn: Drawn;
	artboards: DrawnBoard[];
	checks: CheckRound[];
}

/** What the rounds drew and checked; `reason` says why the design did not pass. */
export interface DrawRounds extends RoundsState {
	reason?: string;
	budgetExceeded?: boolean;
}
