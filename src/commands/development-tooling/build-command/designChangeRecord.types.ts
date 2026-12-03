// @harness-uid u_kw7hf3onif
import type { ChangeBase } from './designChange.types';

/** What a change run drew, kept in `designs/<canvas>/change.json` until its approval. */
export interface PendingChange {
	version: 1;
	page: string;
	change: string;
	base: ChangeBase;
	/** The old | new pictures beside the canvas, by file name. */
	diffs: string[];
	/** The artboards as the run wrote them: file name to SHA-256. The record holds for these only. */
	drawn: Record<string, string>;
	/** Present when no model drew it; such a canvas is never approved. */
	mock?: true;
}

/** The answers of one change run, per artboard path, in the order the models gave them. */
export interface Recording {
	version: 1;
	page: string;
	change: string;
	answers: Record<string, unknown[]>;
}

/** The change an approval approves and the approvals before it, newest first. */
export interface ApprovalLineage {
	change?: string;
	previous?: { revision: string; approvalItem: string; change?: string }[];
}
