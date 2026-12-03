// @harness-uid u_frw3xdffsq
import type { ContractStateEntry, SkippedStateEntry, ThemeMode } from './captureStateSpecs';

export interface CapturedStateShot {
	state: string;
	theme: ThemeMode;
	path: string;
	bytes: number;
}

export interface ModuleCaptureSummary {
	unitId: string;
	componentFile: string;
	themes: ThemeMode[];
	listedStates: string[];
	captured: CapturedStateShot[];
	skipped: SkippedStateEntry[];
	failed: Array<{ state: string; theme: ThemeMode; reason: string }>;
}

export interface ShotRequest {
	url: string;
	componentAbs: string;
	entry: ContractStateEntry;
	theme: ThemeMode;
	outFile: string;
}
