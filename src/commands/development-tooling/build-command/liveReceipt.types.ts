// @harness-uid u_kw7hf3onif
import type { buildInventory } from './buildInventory';
import type { BuildRequest } from './buildStages.types';
import type { TaskBuild } from './buildTask.types';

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
		| 'registering-target'
		| 'queued-task'
		| 'parts-built'
		| 'built'
		| 'build-blocked'
		| 'cancelled';
	designRoute?: { item: string; model: string; cli: string; effort: string };
	taskBuild?: TaskBuild;
	costUsd: number;
	inventoryMinutes: number;
}
