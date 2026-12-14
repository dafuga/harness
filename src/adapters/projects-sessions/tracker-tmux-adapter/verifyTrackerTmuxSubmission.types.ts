// @harness-uid u_fyf7e7kyi5
import type { TrackerTmuxPane } from '../TrackerTmuxAdapter.types';

export type DraftEffects = {
	capture: () => Promise<TrackerTmuxPane | undefined>;
	submit: (draft: TrackerTmuxPane) => Promise<boolean>;
};

export interface CodexDraftObservation {
	expected: string;
	marker: string;
	canConfirm: boolean;
	sent: boolean;
	strictReceipt?: boolean;
}
