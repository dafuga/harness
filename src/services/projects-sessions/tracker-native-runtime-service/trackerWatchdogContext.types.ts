// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogCli, WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export interface TrackerContextSample {
	cwd: string;
	started: number;
	tokens: number;
	wakeupAt?: number;
	model?: string;
	effort?: string;
}

export type TrackerTranscriptRecord = Record<string, unknown>;

export type TrackerHandoffTarget = {
	pane: WatchdogPane;
	id: string;
	requested: number;
	contextLimit?: number | null;
	runId?: number;
	cli?: WatchdogCli | 'gemini';
	reason?: 'context' | 'codex-quota';
};

export type TrackerCompactionAttempts = { at: number; tries: number };

export type TrackerHandoffAttempt = {
	cli: WatchdogCli;
	token?: string;
	observed?: boolean;
	runId: number;
};

export interface TrackerHardStopHost {
	store: TrackerPersistenceService;
	driver: TrackerWatchdogPort;
	items: TrackerItemReadRepository;
	now: number;
	canRelaunch?: boolean;
}
