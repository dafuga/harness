import type {
	PageGateInput,
	PageGateVerdict
} from '../../src/services/agents-providers/PageDecisionsGateService.types';
import type { BinaryMetrics, LatencyStats } from '../gemini-decisions-trials/metrics.types';

export interface HubPageSpikeCase {
	id: string;
	label: 'known-good' | 'known-bad';
	expectedPass: boolean;
	defectDescription: string;
	input: PageGateInput;
}

export interface HubPageSpikeRow {
	id: string;
	label: 'known-good' | 'known-bad';
	pageName: string;
	route: string;
	expectedPass: boolean;
	defectDescription: string;
	verdict: PageGateVerdict;
	correct: boolean;
}

export interface HubPageSpikeReport {
	mock: boolean;
	totalCases: number;
	knownGoodCount: number;
	knownBadCount: number;
	metrics: BinaryMetrics;
	latency: LatencyStats;
	avgInputTokensPerCall: number;
	estimatedLiveUsdPerCall: number;
	actualTotalSpendUsd: number;
	totalInputTokens: number;
	rows: HubPageSpikeRow[];
}

export interface ParsedSpikeArgs {
	live: boolean;
	json: boolean;
	fileIssues: boolean;
	maxRunUsd: number;
}

export interface SpikeRunOptions {
	root?: string;
	live?: boolean;
	fileIssues?: boolean;
	maxRunUsd?: number;
	quotaLogPath?: string;
	apiKey?: string;
	environment?: string;
	logger?: Pick<Console, 'info' | 'warn'>;
}
