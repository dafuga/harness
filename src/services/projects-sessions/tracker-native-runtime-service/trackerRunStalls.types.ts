import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { WatchdogPane } from '../WatchdogPaneService.types';

export type Running = {
	id: number;
	itemId: string;
	cli: string;
	tmux: string;
	startedAt: number;
	paneKey: string | null;
};

export type Progress = {
	at: number;
	commit?: string;
	pushed?: string;
	pull?: string;
	pullPolledAt?: number;
	nudged?: boolean;
};

export type StallTarget = { run: Running; item: TrackerItem; pane: WatchdogPane };
