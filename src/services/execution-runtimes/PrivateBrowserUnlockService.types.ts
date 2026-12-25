// @harness-uid u_5eoo74k57m
import type { Duplex } from 'node:stream';
import type { VaultDevice } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import type { VaultDeviceRepository } from '../../repositories/accounts-access/VaultDeviceRepository';
import type { PrivateBrowserPhoneConfig } from './PrivateBrowserPhoneService.types';
import type { PrivateBrowserKind } from './PrivateBrowserSwitchService.types';

/** The executor's handle on one container whose saved profile is encrypted at rest. */
export interface ProtectedBrowserContainer {
	/** The container's pinned host name, which is also the profile's identity. */
	readonly name: string;
	/** Starts the locked container, pinned to this phone, and resolves once it can be asked. */
	start(approver: VaultDevice, browser?: PrivateBrowserKind): Promise<void>;
	/** One private connection to the waiting container's unlock socket. */
	connect(): Duplex;
	running(): Promise<boolean>;
	/** Stops and removes the container. True only when it saved its profile cleanly. */
	stop(): Promise<boolean>;
}

/** The same container, when its open page can be shown and opened another way. */
export interface ViewableBrowserContainer extends ProtectedBrowserContainer {
	/** One private connection to the open browser's driver. */
	view(): Duplex;
	/** Which browser is open now. */
	browser(): Promise<PrivateBrowserKind>;
	/** Closes the open browser, saves, and opens the page in the other one. */
	reopen(signal: AbortSignal): Promise<PrivateBrowserKind>;
}

export interface PrivateBrowserUnlockConfig {
	container: ProtectedBrowserContainer;
	devices: VaultDeviceRepository;
	deviceId: string;
	signOffer: PrivateBrowserPhoneConfig['signOffer'];
	now?: () => number;
	/** How long the phone has to answer. The container enforces its own 60 s limit as well. */
	windowMs?: number;
}

export type PrivateBrowserProfilePhase = 'locked' | 'starting' | 'waiting' | 'unlocked' | 'closing';

/** Why the profile is locked. Absent before the first session. */
export type PrivateBrowserLockReason =
	| 'saved'
	| 'unsaved'
	| 'cancelled'
	| 'refused'
	| 'expired'
	| 'failed'
	| 'stopped';

export interface PrivateBrowserProfileStatus {
	profile: string;
	phase: PrivateBrowserProfilePhase;
	reason?: PrivateBrowserLockReason;
	/** While waiting, when the phone's chance to answer ends (ms since the epoch). */
	expiresAt?: number;
}
