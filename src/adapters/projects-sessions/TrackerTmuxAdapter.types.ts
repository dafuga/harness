// @harness-uid u_fyf7e7kyi5
import type {
	WatchdogCli,
	WatchdogPane
} from '../../services/projects-sessions/WatchdogPaneService.types';

export interface TrackerTmuxAdapterConfig {
	executable: string;
	node: string;
}

export interface TrackerTmuxPane {
	pane: WatchdogPane;
	id: string;
	pid: number;
	raw: string;
	socket: string;
}

export type TrackerAddressedCli = WatchdogCli | 'gemini';

export type TrackerTmuxNudgeResult = 'delivered' | 'busy' | 'unsubmitted';

export interface TrackerTmuxNudge {
	pane: Pick<WatchdogPane, 'key' | 'name' | 'activity' | 'createdAt' | 'x' | 'y'>;
	cli: TrackerAddressedCli;
	requireWorking?: boolean;
	message: string;
	/** Which sessions may match; defaults to Chief of Staff or Tracker worker names. */
	names?: RegExp;
	/** A run-addressed message may use an available composer while its turn is in progress. */
	delivery?: 'submit' | 'observe';
	/** Require an idle prompt before typing a new draft. */
	waitForIdle?: boolean;
	strictReceipt?: boolean;
	resumeDraft?: boolean;
}

export interface TrackerTmuxClose {
	pane: TrackerTmuxNudge['pane'];
	cli: TrackerAddressedCli;
	attempt?: string;
	observed?: boolean;
	/** Close even without an empty composer: the pane has been silent since its run ended. */
	force?: boolean;
	/** Leave a session whose provider still reports a background shell or monitor. */
	keepBackground?: boolean;
	stillComplete(): boolean;
}
