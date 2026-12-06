// @harness-uid u_twfh3ionfx
// @harness-uid u_myrnwf01t
import type { MythosRunnerAdapter } from '../../adapters/execution-runtimes/MythosRunnerAdapter';
import type { MythosSecretStoreAdapter } from '../../adapters/execution-runtimes/MythosSecretStoreAdapter';

export type MythosAction =
	| 'run'
	| 'setup'
	| 'status'
	| 'down'
	| 'rotate'
	| 'store-key'
	| 'store-nordvpn'
	| 'schedule';

export interface MythosRunInput {
	action: MythosAction;
	args: string[];
	model?: string;
	prompt?: string;
	cwd?: string;
	downloadKbps?: number;
	diskImage?: string;
	force?: boolean;
	ifDue?: boolean;
	keyId?: string;
	cdpUrl?: string;
	profileDir?: string;
	scheduleOp?: string;
	json?: boolean;
	stateDir?: string;
	readStdin?: () => Promise<string>;
	store?: MythosSecretStoreAdapter;
	runner?: MythosRunnerAdapter;
}
