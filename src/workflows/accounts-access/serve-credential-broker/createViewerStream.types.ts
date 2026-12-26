import type { PrivateBrowserAgentAdapterConfig } from '../../../adapters/execution-runtimes/PrivateBrowserAgentAdapter.types';
import type { PrivateBrowserFallbackConfig } from '../../../services/execution-runtimes/PrivateBrowserFallbackService.types';
import type { PrivateBrowserGateService } from '../../../services/execution-runtimes/PrivateBrowserGateService';
import type { PrivateBrowserUnlockService } from '../../../services/execution-runtimes/PrivateBrowserUnlockService';
import type { CardFormGuardHooks } from '../../../utils/execution-runtimes/savedCardFormGuard.types';
import type { PrivateBrowserViewers } from '../serveCredentialBroker.types';

export interface ViewerStreamParts {
	gate: PrivateBrowserGateService;
	profile: PrivateBrowserUnlockService;
	/** The executor's private state folder. */
	state: string;
}

export interface ViewerSessionParts extends Pick<ViewerStreamParts, 'gate' | 'profile'> {
	browser: Pick<PrivateBrowserViewers['browser'], 'browser'>;
}

export interface SwitchingParts extends Pick<PrivateBrowserFallbackConfig, 'view' | 'ask'> {
	browser: PrivateBrowserViewers['browser'];
}

export interface ViewerStream {
	start(): void;
	/** The code a person typed into the iPhone Vault. */
	approve(code: string): Promise<boolean>;
	/** Part of the gate's cleanup: no input is left and the page has the agent's size again. */
	release(): Promise<void>;
	/** The iPhone opened the profile. */
	opened(): void;
	agent: NonNullable<PrivateBrowserAgentAdapterConfig['viewers']>;
	/** Light-browser reader for top-frame card forms and post-fill cleanup. */
	cardFormGuard: CardFormGuardHooks;
	/** Ends every viewer's connection. */
	close(): Promise<void>;
	/** Ends the connections to the browser itself, once it is locked. */
	disconnect(): void;
}
