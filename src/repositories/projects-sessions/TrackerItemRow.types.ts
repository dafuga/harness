// @harness-uid u_xba7ieg4je
import type { trackerItemFields } from '../../adapters/projects-sessions/TrackerSchemaAdapter';
import type { TrackerMapProgressRow } from './TrackerMapProgressRepository.types';

type OptionalFields =
	| 'schedule_hold_reason'
	| 'schedule_never'
	| 'context_limit'
	| 'checkout'
	| 'manual_presence';

type ItemFlags = 'needs_daniel' | 'resolved' | 'deleted';

export type TrackerItemRow = Omit<
	Record<(typeof trackerItemFields)[number], string | null>,
	ItemFlags | OptionalFields
> &
	Partial<Record<OptionalFields | keyof TrackerMapProgressRow, string | null>> &
	Record<ItemFlags, number> & {
		legacy_adapter_manual?: number | null;
		submitted_title?: string | null;
		id: string;
		updated_at: string | null;
		clocks: string;
		area_claim?: string | null;
		chased_clock?: string | null;
		chased_by?: string | null;
		chased_reason?: string | null;
		chased_count?: number | null;
	};

export type TrackerChase = {
	chased_at?: string;
	chased_by?: string | null;
	chased_reason?: string | null;
	chased_count?: number;
};

export type TrackerItemListFilters = {
	status?: string;
	stage?: string;
	kind?: string;
	owner?: string;
	agent?: string;
	parent?: string;
	flagged?: boolean | string;
	chased?: boolean | string;
	recurring?: boolean | string;
	limit?: number | string;
};

export type TrackerItemNote = { at: string; node: string | null; text: string };

export type TrackerItemDetailFields =
	| 'id'
	| 'kind'
	| 'title'
	| 'status'
	| 'due'
	| 'remind_at'
	| 'owner'
	| 'agent'
	| 'parent'
	| 'notes'
	| 'question'
	| 'answer'
	| 'answered_at'
	| 'answered_by'
	| 'created_at'
	| 'created_by'
	| 'updated_at';

export type TrackerNextStep = { next_step?: string; parked_until?: string };
