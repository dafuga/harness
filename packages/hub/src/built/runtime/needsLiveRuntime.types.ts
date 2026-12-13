import type {
	HomeAskConfirm,
	HomeAskOption,
	HomeOpenAsk
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HubAdapter, HubStepRegistry } from './hubAssemblyRuntime.types';

export type { HomeAskConfirm, HomeAskOption, HomeOpenAsk };

/**
 * The released ask fields a submission needs, nothing more. Structurally the
 * same shape as `NeedsAsk` in routes/api/hub-home/needsAnswerClient.types
 * (the needsapi client lane); factory steps receive exactly this object.
 * Every value is copied verbatim from a released `HomeOpenAsk` snapshot ask;
 * this runtime never invents a label, effect, recommendation or confirm.
 */
export interface NeedsLiveAsk {
	itemId: string;
	agentId: string;
	question: string;
	/** Two to four choices from the released flag. */
	options: HomeAskOption[];
	/** Present only when the flag carries `--confirm deploy|money|secret`. */
	confirm?: HomeAskConfirm;
}

/** One compact list tile: released title/question plus the recommended choice only. */
export interface NeedsListTileProps {
	itemId: string;
	agentId: string;
	title: string;
	question: string;
	/** The released recommended option, or null when the ask carries none. */
	recommended: { label: string; effect: string } | null;
	/** Present verbatim when the released flag carries a confirm warning. */
	confirm?: HomeAskConfirm;
}

/** List field props for the Needs-you list page (`asks` binding). No picks or forms. */
export interface NeedsListProps {
	asks: NeedsListTileProps[];
}

/** One released choice in display order: recommended first, keeping its own 1-based number. */
export interface NeedsAnswerOptionProps {
	kind: 'option';
	number: number;
	label: string;
	effect: string;
	recommended: boolean;
}

/** The synthetic trailing Other tile appended at runtime; opens the free-text modal. */
export interface NeedsOtherTileProps {
	kind: 'other';
	label: string;
	effect: string;
}

/** One answer-page option row: a released choice, or the trailing Other tile. */
export type NeedsAnswerRowProps = NeedsAnswerOptionProps | NeedsOtherTileProps;

/** Answer field props for the Needs-you answer page, derived from one released ask. */
export interface NeedsAnswerProps {
	itemId: string;
	agentId: string;
	title: string;
	question: string;
	/** Released choices only, recommended first with original numbers. Other is appended by needsAnswerRows. */
	options: NeedsAnswerOptionProps[];
	/** Present verbatim when the released flag carries `--confirm deploy|money|secret`. */
	confirm?: HomeAskConfirm;
}

/** Field bag matching the needscommand answer bindings: title/question/options/confirm. */
export interface NeedsAnswerFieldProps {
	title: string;
	question: string;
	/** Released choices plus the trailing Other tile, in display order. */
	options: NeedsAnswerRowProps[];
	confirm?: HomeAskConfirm;
}

/** Injected boundaries for a real submission: generated factory steps plus the signed-in adapter. */
export interface NeedsLiveSubmitDeps {
	steps: HubStepRegistry;
	adapter: HubAdapter;
	/** Answer id source for idempotent retries; defaults to a random UUID. */
	newId?: () => string;
}

/** A tapped released choice: its 1-based number, plus the confirm step when required. */
export interface NeedsOptionChoice {
	option: number;
	confirmed?: boolean;
}

export type NeedsLiveErrorCode =
	| 'INVALID_SNAPSHOT'
	| 'INVALID_ASK'
	| 'ASK_NOT_FOUND'
	| 'INVALID_OPTION'
	| 'CONFIRM_REQUIRED'
	| 'MISSING_ANSWER'
	| 'ANSWER_TOO_LONG'
	| 'STEP_MISSING'
	| 'STEP_FAILED'
	| 'BAD_DESCRIPTOR'
	| 'ADAPTER_ERROR';
