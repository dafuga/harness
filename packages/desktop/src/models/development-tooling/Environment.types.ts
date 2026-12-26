// @harness-uid u_uhyljnc37o
import type { RemoteDesktopControl } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import type {
	RemoteAccountComputer,
	RemoteAccountComputerInput,
	RemoteMobileControl
} from '../../../../remote/src/models/networking-security/RemoteControl.types';
import type { RemoteMobileStatus } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import type { TrackerHomeSource } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { PrivateBrowserConnect } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
import type { DesktopBridge } from './DesktopBridge.types';
import type { RemoteMethod } from '../../../../remote/src/models/Remote.types';
import type { WireChannel } from '../../../../remote/src/models/Remote.types';
import type { TrackerChangeEvent } from '$reports/lib/projects-sessions/realtime/realtime.types';
import type { NativeHostedStatus } from '../projects-sessions/ProjectContext.types';

import type { PhoneTrackerResult, PhoneTrackerTool, PhoneTrackerTools } from './PhoneTracker.types';

export { nativeAccountContext } from './EnvironmentValues';

export interface NativeAccountContext {
	readonly environment?: Environment;
	readonly signedIn: boolean;
	readonly accountName?: string;
	readonly accountId?: string;
	signOut(): void;
}

export type EnvironmentKind = 'electron' | 'capacitor' | 'web';

/** The control port of this runtime, if it has one: never both. */
export interface RemotePorts {
	/** Electron only: phone access to this computer. Public metadata, no credential. */
	host?: RemoteDesktopControl;
	/** Capacitor only: this phone's connection to a computer. */
	phone?: RemoteMobileControl;
}

/** What one runtime gives the one renderer. Exactly one adapter is chosen when a page starts. */
export interface Environment extends RemotePorts {
	kind: EnvironmentKind;
	/** The typed product interface; absent where a page is a preview. */
	bridge: DesktopBridge | undefined;
	/** Whether a folder of this device can be added as a project. */
	local: boolean;
	/** Capacitor only: this phone has a Hub account of its own, read without any computer. */
	account?: boolean;
	/** Capacitor only: local Tracker reads and an independent app refresh control. */
	tracker?: PhoneTrackerTools;
	/** Capacitor only: native Swift private-browser viewer relay transport. */
	connectPrivateBrowser?: PrivateBrowserConnect;
	trackerHome?: TrackerHomeSource;
	personalTasks?: DesktopBridge['personalTasks'];
}

/** What a page can see of its host besides the document. */
export interface EnvironmentHost {
	harness?: DesktopBridge;
	harnessRemote?: Partial<RemoteDesktopControl>;
	Capacitor?: { isNativePlatform?: () => boolean };
}

/**
 * What the plugin reports: the published status, and beside it what the computer said when it
 * attached this phone: the methods it allowed, and whether its screen is locked. Each is absent
 * where it is not known; an absent lock state is unknown, never unlocked.
 */
export type RemoteNativeStatus = RemoteMobileStatus & {
	methods?: RemoteMethod[];
	locked?: boolean;
	/** Only a Debug build that was started for a local test fixture says this; a release never. */
	fixture?: boolean;
};

/** An answer of the computer, or the copy the phone kept of one with the time it was saved. */
export interface RemoteNativeAnswer {
	value: unknown;
	cachedAt?: string | null;
}

/** One event of the computer as the plugin hands it on: decrypted, in order, never twice. */
export interface RemoteNativeEvent {
	channel: WireChannel;
	sequence: number;
	value: unknown;
}

export interface RemoteNativeEvents {
	status: RemoteNativeStatus;
	event: RemoteNativeEvent;
	/** The Tracker copy moved, or the pushes that say so started or stopped. */
	tracker: TrackerChangeEvent;
	privateBrowserCode: { sessionId: string; code: string | null };
	privateBrowserLost: { sessionId: string };
}

/**
 * The `HarnessRemote` plugin as the page sees it. The Swift side owns the socket, the keys, the
 * credential, the encryption and the saved copies; none of them crosses this interface.
 */
export interface RemoteNativePlugin {
	computers?(): Promise<{ computers: RemoteAccountComputer[] }>;
	connectAccountComputer?(input: RemoteAccountComputerInput): Promise<RemoteNativeStatus>;
	status(): Promise<RemoteNativeStatus>;
	disconnect(): Promise<RemoteNativeStatus>;
	request(call: { method: string; input: Record<string, unknown> }): Promise<RemoteNativeAnswer>;
	trackerTool?(call: {
		name: PhoneTrackerTool;
		input: Record<string, unknown>;
	}): Promise<PhoneTrackerResult>;
	refreshTracker?(): Promise<void>;
	/** Whether tracker changes are being pushed now; `tracker` events report what follows. */
	trackerPush?(): Promise<Pick<TrackerChangeEvent, 'state'>>;
	privateBrowserOpen?(call: { hostId: string }): Promise<{ sessionId: string }>;
	privateBrowserRequest?(call: {
		sessionId: string;
		method: string;
		input: Record<string, unknown>;
	}): Promise<{ value: unknown }>;
	privateBrowserClose?(call: { sessionId?: string }): Promise<void>;
	addListener<K extends keyof RemoteNativeEvents>(
		eventName: K,
		listener: (value: RemoteNativeEvents[K]) => void
	): Promise<{ remove(): Promise<void> }>;
}

/** One call of the page to its Hub account: a path of the project API, its fields and its body. */
export interface AccountNativeCall {
	method: 'GET' | 'POST';
	path: string;
	query?: Record<string, string>;
	body?: unknown;
}

/** What the Hub answered, as the plugin hands it on: its status, its media type, base64 bytes. */
export interface AccountNativeReply {
	status: number;
	contentType: string;
	data: string;
}

/** A status as the plugin states it; the page keeps only the public fields of NativeHostedStatus. */
export type AccountNativeStatus = Omit<NativeHostedStatus, 'state'> & { state: string };

/**
 * The `HarnessAccount` plugin as the page sees it. The Swift side owns the Hub origin, the
 * verifier, the nonce and the session, and signs every call; none of them crosses this interface.
 */
export interface AccountNativePlugin {
	status(): Promise<AccountNativeStatus>;
	connect(input?: { google?: boolean }): Promise<AccountNativeStatus>;
	disconnect(): Promise<AccountNativeStatus>;
	request(call: AccountNativeCall): Promise<AccountNativeReply>;
}
export {
	type RemoteBinary,
	type RemoteGrant,
	type RemoteMethod,
	type RemoteRevision,
	type WireChannel,
	type RemoteDesktopControl,
	type RemoteDeviceInfo,
	type RemoteHostStatus,
	type RemoteMobileControl,
	type RemoteMobileStatus,
	type RemotePairingRequest,
	remoteContext
} from './EnvironmentValues';
