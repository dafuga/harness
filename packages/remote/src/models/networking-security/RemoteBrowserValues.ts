import type { RemoteBrowserState } from './RemoteBrowser.types';

/**
 * A private browser on its own executor. No computer host lists these, so a Mac can never offer
 * them by accident, and none is a mutation: input is never remembered by request id or replayed.
 */
export const browserMethods = [
	'browserStatus',
	'browserFrame',
	'browserControl',
	'browserInput',
	'browserReload',
	'browserEnd'
] as const;

/** All a device may call before the iPhone Vault confirmed the code it shows. */
export const browserPairMethod = 'browserPair';

/** The size an agent always works in. Viewers show it smaller; only a person in control changes it. */
export const browserPage = { width: 1280, height: 800 } as const;

export const browserLimits = {
	inputEvents: 32,
	textLength: 512,
	minWidth: 280,
	minHeight: 200,
	maxWidth: 1600,
	maxHeight: 1600
} as const;

export const browserStates = [
	'approval',
	'preparing',
	'watching',
	'taking-control',
	'controlling',
	'checking',
	'held',
	'busy',
	'ended'
] as const;

/** The page is sent in these states only. `held` shows it only to the device that left it. */
export const browserShownStates: readonly RemoteBrowserState[] = [
	'watching',
	'taking-control',
	'controlling',
	'held'
];

export const browserKeys = [
	'Backspace',
	'Delete',
	'Enter',
	'Tab',
	'BackTab',
	'Escape',
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	'Home',
	'End',
	'PageUp',
	'PageDown'
] as const;

export const browserListStates = ['live', 'needs', 'paused'] as const;
