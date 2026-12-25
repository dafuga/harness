import type {
	browserKeys,
	browserMethods,
	browserPairMethod,
	browserStates
} from './RemoteBrowserValues';

export type RemoteBrowserMethod = (typeof browserMethods)[number] | typeof browserPairMethod;
export type RemoteBrowserState = (typeof browserStates)[number];
export type RemoteBrowserKey = (typeof browserKeys)[number];

export interface RemoteBrowserSize {
	width: number;
	height: number;
}

/** The field that has the cursor, as fractions of the page. Its content is never sent. */
export interface RemoteBrowserField {
	secret: boolean;
	top: number;
	bottom: number;
}

export interface RemoteBrowserStatus {
	state: RemoteBrowserState;
	/** Host and path only. A query can carry a secret. */
	address: string;
	/** The agent stopped and waits for a person. */
	need?: boolean;
	/** The open page can still be loaded another way. How is never sent: viewers do not need it. */
	reloadable?: boolean;
	/** This approval continues a session that is already open. */
	continues?: boolean;
	/** Why the agent is held. `start`: this executor has not seen a checked page yet. */
	held?: 'start' | 'connection' | 'result' | 'reload';
	/** Only for the device in control. */
	lease?: { id: string; endsInMs: number; extendable: boolean; field?: RemoteBrowserField };
	/** After the end: false when the last save failed and the one before it was kept. */
	saved?: boolean;
	/** After the end: the iPhone never opened it. */
	unopened?: 'refused' | 'other';
}

export interface RemoteBrowserFrame extends RemoteBrowserSize {
	/** Names the open page. It changes with every page that opens, closes or loads. */
	page: string;
	sequence: number;
	/** One JPEG picture, base64. The newest only: a missed picture is never sent later. */
	data: string;
}

export interface RemoteBrowserView {
	status: RemoteBrowserStatus;
	frame: RemoteBrowserFrame | null;
}

/** Positions are fractions of the shown page, so a resize on either side cannot misplace a tap. */
export type RemoteBrowserInput =
	| { type: 'tap'; x: number; y: number }
	| { type: 'scroll'; x: number; y: number; dx: number; dy: number }
	| { type: 'text'; text: string }
	| { type: 'key'; key: RemoteBrowserKey }
	| { type: 'page'; to: 'back' | 'forward' | 'reload' };

export type RemoteBrowserControl =
	| { action: 'take'; size: RemoteBrowserSize }
	| { action: 'extend' | 'handBack'; lease: string };

export interface RemoteBrowserInputs {
	lease: string;
	/** The page of the picture this person saw. Nothing is typed into any other page. */
	page: string;
	sequence: number;
	events: RemoteBrowserInput[];
}
/** `accepted` is false when another page opened first. The rest of the batch was then dropped. */
export interface RemoteBrowserInputResult {
	accepted: boolean;
}
export {
	browserKeys,
	browserLimits,
	browserMethods,
	browserPage,
	browserShownStates,
	browserStates
} from './RemoteBrowserValues';

export const browserListStates = ['live', 'needs', 'paused'] as const;

/** What an agent says it opened the browser for. */
export interface BrowserTask {
	taskTitle?: string;
	agentName?: string;
}

/**
 * What the owner's list of browsers may say. The relay and the Hub can read it, so it never holds
 * the website or its address. No `state` means that no browser is open.
 */
export interface BrowserFacts extends BrowserTask {
	state?: (typeof browserListStates)[number];
}
