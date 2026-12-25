import type {
	RemoteBrowserField,
	RemoteBrowserFrame,
	RemoteBrowserInput,
	RemoteBrowserSize
} from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserGateService } from './PrivateBrowserGateService';
import type { PrivateBrowserSwitchService } from './PrivateBrowserSwitchService';
import type { PrivateBrowserLockReason } from './PrivateBrowserUnlockService.types';

/** The open page, whichever browser shows it. */
export interface PrivateBrowserView {
	/** The newest picture after this number, or null when there is none yet. */
	frame(after: number): Promise<RemoteBrowserFrame | null>;
	status(): Promise<{ address: string; field?: RemoteBrowserField; failed?: boolean }>;
	size(size: RemoteBrowserSize): Promise<void>;
	/** False when `page` is no longer the open page. Checked again before every letter. */
	input(page: string, event: RemoteBrowserInput): Promise<boolean>;
}

export interface PrivateBrowserStreamSession {
	phase(): 'approval' | 'open' | 'ended';
	/** Why it is closed, when that is known. */
	closed(): PrivateBrowserLockReason | undefined;
	/** The agent stopped and asked for a person. */
	need(): boolean;
	/** Saves, then opens the page another way after a new iPhone approval. */
	renew(): Promise<void>;
	/** Saves and locks. False when the last save failed and the one before it was kept. */
	end(): Promise<boolean>;
}

export interface PrivateBrowserStreamConfig {
	gate: PrivateBrowserGateService;
	view: PrivateBrowserView;
	switcher: Pick<PrivateBrowserSwitchService, 'person'>;
	session: PrivateBrowserStreamSession;
	/** Approved with the iPhone Vault and not revoked. Asked again for every call. */
	approved(deviceId: string): boolean;
	/** How long the device in control may be silent before its connection counts as dropped. */
	silenceMs?: number;
}

/** What one connection holds. The gate knows it by `holder`, so a second window is another person. */
export interface PrivateBrowserHolder {
	readonly deviceId: string;
	readonly holder: string;
	lease?: string;
	taking: boolean;
	/** Taking over a page that another device left. It is not shown before control is given. */
	blind?: boolean;
	closed: boolean;
	/** The last accepted input batch, so a repeated or late one is refused. */
	sequence: number;
	size?: RemoteBrowserSize;
	seen: number;
}

/** One viewer's connection. The transport feeds it calls and closes it when it ends. */
export interface PrivateBrowserViewerLink {
	call(method: string, input: Record<string, unknown>): Promise<unknown>;
	close(): Promise<void>;
}
