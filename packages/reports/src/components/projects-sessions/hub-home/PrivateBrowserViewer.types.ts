import type {
	PrivateBrowserHooks,
	PrivateBrowserPeer
} from '../../../../../hub/src/services/networking-security/admitPrivateBrowser.types';
import type {
	RemoteBrowserFrame,
	RemoteBrowserState,
	RemoteBrowserStatus,
	RemoteBrowserView
} from '../../../../../remote/src/index';

export type { PrivateBrowserHooks, PrivateBrowserPeer };

export interface PrivateBrowserTarget {
	hostId: string;
	sessionId: string;
}

export type PrivateBrowserConnect = (
	target: PrivateBrowserTarget,
	hooks: PrivateBrowserHooks
) => Promise<PrivateBrowserPeer>;

export interface PrivateBrowserLinkEvents {
	code(value?: string): void;
	/** The number of the picture shown now. The computer answers with a newer one. */
	after(): number;
	/** Returns how long to wait when no new picture came, or undefined to stop asking. */
	view(next: RemoteBrowserView): number | undefined;
	lost(): void;
}

export type PrivateBrowserViewerState = RemoteBrowserState | 'connecting' | 'offline';

export interface PrivateBrowserViewerView {
	state: PrivateBrowserViewerState;
	status?: RemoteBrowserStatus;
	frame?: RemoteBrowserFrame;
	/** This device is new: the code to type into the iPhone Vault. */
	code?: string;
	/** The connection dropped while this person had control, so the agent is stopped. */
	lost?: boolean;
	/** The last thing the person asked for did not work. */
	failed?: boolean;
	/** Control ended because the time was over. */
	ranOut?: boolean;
}

/** One row of `GET /api/remote/browsers`. The Hub adds no task, agent or state: it cannot see them. */
export interface PrivateBrowserListItem extends PrivateBrowserTarget {
	title: string;
	computerName: string;
	online: boolean;
}

export interface PrivateBrowserViewerProps extends PrivateBrowserTarget {
	title: string;
	computerName: string;
	/** Left out on screen when nobody knows it. */
	taskTitle?: string;
	agentName?: string;
	statechanged?: (state: PrivateBrowserViewerState) => void;
	closed?: (value: '') => void;
	ended?: (saved: boolean) => void;
	/** How to reach the computer. A page leaves this out; pictures and tests give their own. */
	connect?: PrivateBrowserConnect;
}

export type PrivateBrowserAskKind = 'end' | 'reload';
