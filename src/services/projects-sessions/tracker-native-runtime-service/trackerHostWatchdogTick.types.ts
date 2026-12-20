import type { WatchdogPane } from '../WatchdogPaneService.types';

export interface WatchdogTickDependencies {
	hasTranscriptRoots: boolean;
	chiefOfStaff: boolean;
	scanTranscripts: (signal: AbortSignal) => Promise<void>;
	pollSessions: (signal: AbortSignal) => Promise<Map<string, WatchdogPane> | undefined>;
	relayCheck?: (signal: AbortSignal) => Promise<void>;
	onSessions: (sessions: Map<string, WatchdogPane>) => void;
	canLaunch: () => boolean;
	watchLaunchRequests: (canLaunch: boolean) => boolean;
	runCos: (signal: AbortSignal, launchAlert: boolean) => Promise<void>;
	deliverAnswers: (signal: AbortSignal) => Promise<void>;
	deliverMessages: (signal: AbortSignal) => Promise<void>;
}
