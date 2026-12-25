// @harness-uid u_2gqbg52t3o
import type { Socket } from 'node:net';
import type { BrowserTask } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserPhoneService } from '../../services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserFieldScope } from '../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import type { PrivateBrowserGateService } from '../../services/execution-runtimes/PrivateBrowserGateService';
import type { PrivateBrowserUnlockService } from '../../services/execution-runtimes/PrivateBrowserUnlockService';
import type { PrivateBrowserPreparation } from '../../services/execution-runtimes/PrivateBrowserGateService.types';

export interface PrivateBrowserAgentAdapterConfig {
	/** Absolute path in a directory the executor can write and the agent can only traverse. */
	socketPath: string;
	agentUid: number;
	/** Wire the kernel lookup from VaultPeerAdapter. Never trust request headers for identity. */
	peerUid(socket: Socket): number | null;
	gate: PrivateBrowserGateService;
	/** Selected by the executor after validating the paired device and reviewed recipe. */
	deviceId: string;
	nativeEntry: {
		delivery: PrivateBrowserPhoneService;
		/** The executor's reviewed scope for the observed tab, evaluated after reads drain. */
		reviewedField(): PrivateBrowserFieldScope | undefined;
	};
	viewerEntry?: {
		prepare: PrivateBrowserPreparation;
		show(requestId: string): Promise<boolean>;
	};
	/** Present when the browser's profile is encrypted. Nothing is read while it is locked. */
	profile?: Pick<PrivateBrowserUnlockService, 'open' | 'close' | 'status' | 'unlocked'>;
	/** Present when approved devices can watch through the relay. */
	viewers?: {
		/** What the next session is for. Ignored while one is open or being asked for. */
		begin(task: BrowserTask): void;
		/** Shows them that a person is needed. False while the agent is not at work. */
		ask(): boolean;
		/** Runs after every reviewed read. */
		afterRead(): void;
		state(): 'online' | 'offline' | 'unregistered';
	};
	/** One reviewed operation returning only approved output. It must drain its browser work. */
	reviewedRead(signal: AbortSignal): Promise<unknown>;
}
