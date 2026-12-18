import type { D1Database } from '@cloudflare/workers-types';
export interface GrantRow {
	id: string;
	code: string;
	public_key: string;
	expires_at: number;
	pair_until: number;
	denied_at: number | null;
	approved_at: number | null;
	revoked_at: number | null;
}

export interface GrantEnv {
	CLOUD_GRANTS: D1Database;
	HARNESS_CLOUD_PHONE_KEY: string;
	HARNESS_CLOUD_DEVICE_KEY: string;
	CLOUD_GRANT_SEED: string;
	CLOUD_ACCESS_JSON?: string;
}
