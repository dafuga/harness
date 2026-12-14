import type {
	HomeAskConfirm,
	HomeAskOption,
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

/**
 * The released-flag fields an answer needs, nothing more. Factory steps and list
 * tiles derive these verbatim from the signed-in Home snapshot (`openAsks`, or
 * the agent ask); they never invent labels or effects of their own.
 */
export interface NeedsAsk {
	itemId: string;
	agentId: string;
	question: string;
	/** Two to four choices from the released flag. */
	options: HomeAskOption[];
	/** Present only when the flag carries a `--confirm deploy|money|secret` warning. */
	confirm?: HomeAskConfirm;
	/** Snapshot timestamp (askedAt) when present; distinguishes re-flagged identical questions. */
	since?: string;
}

/** A tapped choice: its 1-based number, plus the confirm step when the ask requires one. */
export interface NeedsOptionChoice {
	option: number;
	/** Must be true before an option of a confirm ask may be sent. */
	confirmed?: boolean;
}

/** Minimal Web Storage subset for persisting one idempotent answerId across retries and reloads. */
export interface AnswerIdStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** Builds one answer message; `newId` or `storage` keeps one idempotent id across retries and reloads. */
export interface NeedsAnswerBuildDeps {
	newId?: () => string;
	storage?: AnswerIdStorage;
	confirmed?: boolean;
}

/** Signed-in browser calls the answer client needs; satisfied by the Hub `browserApi`. */
export interface NeedsAnswerApi {
	get<T>(path: string, query?: { id: string }): Promise<T>;
	send<T>(method: 'POST', path: string, body?: unknown): Promise<T>;
}

/** Request an assembly adapter may carry into the canonical answer endpoint. */
export interface NeedsAnswerRequest {
	method: string;
	path: string;
	body?: unknown;
}

export type { HomeAskConfirm, HomeAskOption, HomeChatInput, HomeChatReceipt };
