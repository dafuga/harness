// @harness-uid u_kw7hf3onif
import type { FactoryBuildReceipt } from './factoryBuild.types';

/** What the build sheet shows from a run. */
export type FactoryBuildSheetRun = Pick<
	FactoryBuildReceipt,
	'mode' | 'status' | 'costUsd' | 'paidCalls' | 'steps'
> &
	Partial<Pick<FactoryBuildReceipt, 'model' | 'modelCalls'>>;

export interface FactoryBuildSheetPaths {
	htmlPath: string;
	desktopPng: string | null;
	phonePng: string | null;
}
