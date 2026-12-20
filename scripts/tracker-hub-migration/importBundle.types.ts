export interface ExportedOpRecord {
	rawFields?: string;
	seq: number;
	op_id: string;
	item_id: string;
	fields: Record<string, unknown>;
	hlc: string;
	node: string;
	received_at: number | null;
	actor?: string | null;
}
