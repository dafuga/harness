import type { ProcessRow } from '../../../utils/development-tooling/processDescendants';

export interface CommandProcessRow extends ProcessRow {
	args: string;
}

export interface ManagedRunReceiptHint {
	runId: number;
	itemId: string;
	tmux: string;
}
