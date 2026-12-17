export interface GrantRow {
	id: string;
	repository: string;
	scope: string;
	expires_at: number;
	pair_until: number;
	denied_at: number | null;
	approved_at: number | null;
	revoked_at: number | null;
}
