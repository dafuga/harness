export interface RemoteStatusPayload {
	ok: true;
	db_id: string;
	max: number;
	counts: {
		ops: number;
		items: number;
		item_notes: number;
		meta: number;
	};
}
