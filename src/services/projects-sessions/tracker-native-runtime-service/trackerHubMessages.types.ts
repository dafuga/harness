// @harness-uid u_bl6xl2h4a3
import type { TrackerAddressedCli } from '../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export type Destination = {
	name: string;
	expected: { startedAt: number; cli: TrackerAddressedCli; key?: string };
};

export interface HubMessageDelivery {
	store: TrackerPersistenceService;
	driver: TrackerWatchdogPort;
	now?: () => number;
}

export type LocalRun = {
	item_id: string;
	state: string;
	ended_at: number | null;
	started_at: number | null;
	cli: string;
	tmux: string | null;
};

export type EndedRun = { runId: number; node: string; tmux?: string | null };
