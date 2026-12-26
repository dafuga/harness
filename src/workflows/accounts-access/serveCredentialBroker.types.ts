// @harness-uid u_ydbpwntlfp
import type { JWTVerifyGetKey } from 'jose';
import type { VaultDeviceRepository } from '../../repositories/accounts-access/VaultDeviceRepository';
import type { VaultDevice } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import type { PrivateBrowserAgentAdapter } from '../../adapters/execution-runtimes/PrivateBrowserAgentAdapter';
import type { PrivateBrowserGateService } from '../../services/execution-runtimes/PrivateBrowserGateService';
import type { PrivateBrowserPhoneRoutes } from '../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import type { PrivateBrowserUnlockService } from '../../services/execution-runtimes/PrivateBrowserUnlockService';
import type {
	ProtectedBrowserContainer,
	ViewableBrowserContainer
} from '../../services/execution-runtimes/PrivateBrowserUnlockService.types';
import type { ViewerStream } from './serve-credential-broker/createViewerStream.types';
import type { ProtectedBrowserConfig } from '../../adapters/execution-runtimes/ProtectedBrowserAdapter.types';
import type { PrivateBrowserViewerService } from '../../services/execution-runtimes/PrivateBrowserViewerService';
import type { PrivateBrowserViewerConfig } from '../../services/execution-runtimes/PrivateBrowserViewerService.types';
import type { PrivateBrowserAgentAdapterConfig } from '../../adapters/execution-runtimes/PrivateBrowserAgentAdapter.types';
import type {
	PrivateBrowserCleanup,
	PrivateBrowserPreparation
} from '../../services/execution-runtimes/PrivateBrowserGateService.types';
import type {
	PrivateBrowserFieldScope,
	PrivateBrowserPhoneConfig
} from '../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import type { VaultLeaseEnded } from '../../services/accounts-access/VaultLeaseKeeperService.types';

export interface CredentialBrokerOptions {
	socket: string;
	state: string;
	/** JSON file `{ "devices": [{ "id", "role", "signingKey" }] }` of enrolled phones. */
	trust: string;
	origin: string;
	/** Executor-owned agent socket, reviewed browser callbacks and one enrolled approver on a protected host. */
	privateBrowserExecutor?: PrivateBrowserExecutorOptions;
	passwordConfig?: string;
	onTeardown?: (plan: VaultLeaseEnded) => void;
}

export interface PrivateBrowserExecutorOptions {
	agent: Omit<PrivateBrowserAgentAdapterConfig, 'gate' | 'nativeEntry' | 'viewerEntry' | 'viewers'>;
	cleanup: PrivateBrowserCleanup;
	reviewedField(): PrivateBrowserFieldScope | undefined;
	submitField: PrivateBrowserPhoneConfig['submitField'];
	cardFormGuard?: PrivateBrowserPhoneConfig['cardFormGuard'];
	viewer?: PrivateBrowserViewerDriver;
	/** Optional loopback listener for the signed native device and private browser routes. */
	phonePort?: number;
	/**
	 * Trust the agent's phone through its Google sign-in. The trust file then cannot add that
	 * device. `keys` replaces Google's published signing keys in tests only.
	 */
	phoneSignIn?: PrivateBrowserPhoneSignIn;
	/** The encrypted browser this executor opens with a phone approval and locks again. */
	container?: ProtectedBrowserContainer;
	/** Lets approved devices watch that same browser through the sealed relay. */
	viewers?: PrivateBrowserViewers;
}

export interface PrivateBrowserViewers {
	/** The relay's exact origin. The computer only dials out to it. */
	origin: string;
	/** What a viewer calls this computer. */
	name: string;
	browser: ViewableBrowserContainer;
}

export interface PrivateBrowserPhoneSignIn {
	/** Pinned Google account ID, or the verified owner email used to pin it on first binding. */
	subject: string | { verifiedEmail: string };
	keys?: JWTVerifyGetKey;
}

export interface PrivateBrowserTrust {
	devices: VaultDeviceRepository;
	trusted: VaultDevice[];
	signOffer: PrivateBrowserPhoneConfig['signOffer'];
	/** The executor's private state folder. */
	state: string;
}

export interface PhoneSignInHandler {
	bind(input: unknown): Promise<{ deviceId: string; status: 'bound' }>;
}

export interface PhoneSignInSetup {
	signIn: PrivateBrowserPhoneSignIn;
	devices: VaultDeviceRepository;
	origin: string;
	state: string;
	deviceId: string;
}

/** Default export from the operator-reviewed driver loaded by the installed CLI. */
export interface PrivateBrowserDriver extends Pick<
	PrivateBrowserExecutorOptions,
	'cleanup' | 'reviewedField' | 'submitField' | 'cardFormGuard' | 'viewer' | 'phonePort'
> {
	peerBinary: string;
	agentSocket: string;
	deviceId: string;
	reviewedRead: PrivateBrowserExecutorOptions['agent']['reviewedRead'];
	/** A reviewed driver names the account only; Harness chooses Google's keys. */
	phoneSignIn?: Pick<PrivateBrowserPhoneSignIn, 'subject'>;
	/** Names the encrypted container only; Harness runs it with fixed confinement. */
	protectedBrowser?: ProtectedBrowserConfig;
	/** Lets approved devices watch it through this relay. */
	viewerRelay?: Pick<PrivateBrowserViewers, 'origin' | 'name'>;
}

export interface PrivateBrowserViewerDriver extends Omit<
	PrivateBrowserViewerConfig,
	'gate' | 'deviceId'
> {
	port: number;
	prepare: PrivateBrowserPreparation;
	tracker: { executable: string; item: string };
}

export interface PrivateBrowserRuntime {
	gate: PrivateBrowserGateService;
	delivery: PrivateBrowserPhoneRoutes;
	profile?: PrivateBrowserUnlockService;
	agent: PrivateBrowserAgentAdapter;
	viewer?: { service: PrivateBrowserViewerService; port: number };
	stream?: ViewerStream;
}
