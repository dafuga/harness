// @harness-uid u_kw7hf3onif
import type { buildInventory } from './buildInventory';
import type { BuildRequest } from './buildStages.types';
import type { TaskBuild } from './buildTask.types';
import type { SizeVerdict } from './part-tester/partThemes.types';

export type BuildInventory = Awaited<ReturnType<typeof buildInventory>>;

/** Whole-page judgment coverage across desktop, tablet and phone viewports in light and dark themes. */
export interface PageJudgment {
	part: string;
	verdict: 'pass' | 'fail';
	sizes: SizeVerdict[];
	judged: number;
	passed: number;
	failed: number;
}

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
	pageJudgment?: PageJudgment;
	costUsd: number;
	inventoryMinutes: number;
}
