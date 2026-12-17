export interface StoredOpRow {
	[key: string]: SqlStorageValue;
	seq: number;
	op_id: string;
	item_id: string;
	fields: string;
	hlc: string;
	node: string;
	actor: string | null;
}
