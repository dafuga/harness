import type {
	E2eBudgetMode,
	E2eProfileName
} from '../../validators/verification-evidence/E2eConfig.types';

export type E2eEngineName = 'chromium' | 'webkit' | 'firefox' | 'ios-simulator' | 'macos-electron';

export interface BudgetNoiseMargin {
	percent: number;
	minMs: number;
}

export interface BudgetKnownMiss {
	ticket: string;
	reason?: string;
	ceilingTimeMs?: number;
	ceilingBytes?: number;
}

export interface BudgetEntry {
	engine: E2eEngineName;
	profile: E2eProfileName;
	step: string;
	targetTimeMs: number;
	targetBytes: number;
	warnOnly?: boolean;
	knownMiss?: BudgetKnownMiss;
}

export interface BudgetFile {
	version: 2;
	status: 'provisional' | 'agreed';
	margin: BudgetNoiseMargin;
	byteFloor: number;
	optionalEngines?: E2eEngineName[];
	budgets: BudgetEntry[];
	downloads?: BudgetEntry[];
}

export interface PerfMeasurementStep {
	profile: E2eProfileName;
	step: string;
	medianReadyMs?: number;
	medianTimeMs: number;
	medianTotalBytes: number;
}

export interface PerfBaselineFile {
	engine: E2eEngineName;
	recordedAt?: string;
	steps: PerfMeasurementStep[];
}

export type BudgetVerdictStatus = 'pass' | 'warn' | 'known-miss' | 'miss' | 'missing';

export interface BudgetRowVerdict {
	engine: E2eEngineName;
	profile: E2eProfileName;
	step: string;
	status: BudgetVerdictStatus;
	measuredTimeMs: number | null;
	targetTimeMs: number;
	measuredBytes: number | null;
	targetBytes: number;
	detail: string;
}

export interface BudgetVerdictCounts {
	pass: number;
	warn: number;
	knownMiss: number;
	miss: number;
	missing: number;
}

export interface BudgetEvaluationReport {
	mode: E2eBudgetMode;
	ok: boolean;
	counts: BudgetVerdictCounts;
	rows: BudgetRowVerdict[];
	generatedAt: string;
}
