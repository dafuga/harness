// @harness-uid u_kw7hf3onif
import type { buildInventory } from './buildInventory';
import type { BuildRequest } from './buildStages.types';

export type BuildInventory = Awaited<ReturnType<typeof buildInventory>>;

export interface LiveReceipt extends BuildRequest {
	schemaVersion: 1;
	mode: 'live';
	inventory: BuildInventory;
	status:
		| 'recording-inventory'
		| 'awaiting-design'
		| 'routing-design'
		| 'design-routed'
		| 'cancelled';
	designRoute?: { item: string; model: string; cli: string; effort: string };
	costUsd: number;
	inventoryMinutes: number;
}
