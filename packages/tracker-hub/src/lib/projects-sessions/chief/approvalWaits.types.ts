export interface ApprovalItemRow extends Record<string, SqlStorageValue> {
	id: string;
	state: string;
	clocks: string;
	updated_at: string | null;
}

export interface ApprovalDecision {
	answeredAt: string;
	answeredBy: string | null;
	actor: string | null;
}

export interface ParsedApprovalItem {
	id: string;
	state: Record<string, unknown>;
	clocks: Record<string, string>;
	updatedAt: string | null;
}
