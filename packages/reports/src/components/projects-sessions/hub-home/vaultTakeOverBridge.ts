import type { BrowserFacts } from '../../../../../remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserListItem } from './PrivateBrowserViewer.types';

export interface VaultTakeOverWish {
	requestId: string;
	executor: string;
	origin: string;
	tabId: string;
	action?: string;
}

export interface ResolvedTakeOver {
	sessionId: string;
	requestId: string;
	canUseSavedCard: boolean;
}

function isValidHttpsOrigin(raw: unknown): boolean {
	if (typeof raw !== 'string' || !raw.startsWith('https://')) return false;
	try {
		return new URL(raw).origin === raw;
	} catch {
		return false;
	}
}

function clean(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

/**
 * A Vault takeOver event is only a wish to open a browser viewer.
 * Existing sign-in status and live online session checks decide whether it opens.
 */
export function resolveTakeOverWish(
	wish: Partial<VaultTakeOverWish> | null | undefined,
	sessions: readonly (PrivateBrowserListItem & BrowserFacts)[],
	signedIn: boolean
): ResolvedTakeOver | null {
	if (!signedIn || !wish || !isValidHttpsOrigin(wish.origin)) return null;
	const requestId = clean(wish.requestId);
	const tabId = clean(wish.tabId);
	if (!requestId || !tabId || !clean(wish.executor)) return null;
	const match = sessions.find((row) => row.sessionId === tabId && row.online && Boolean(row.state));
	if (!match) return null;
	return {
		sessionId: match.sessionId,
		requestId,
		canUseSavedCard: wish.action === 'fill-card'
	};
}

/** Coordinates Vault takeOver events with BrowserSessionWindow, Hand back, and Use saved card. */
export function createTakeOverController(deps: {
	isSignedIn: () => boolean;
	getSessions: () => readonly (PrivateBrowserListItem & BrowserFacts)[];
	openViewer: (resolved: ResolvedTakeOver) => void;
	closeViewer?: () => void;
	openVaultRequest: (requestId: string) => void;
}) {
	let active: ResolvedTakeOver | null = null;
	return {
		get active() {
			return active;
		},
		handleWish(wish: Partial<VaultTakeOverWish> | null | undefined): boolean {
			const resolved = resolveTakeOverWish(wish, deps.getSessions(), deps.isSignedIn());
			if (!resolved) return false;
			active = resolved;
			deps.openViewer(resolved);
			return true;
		},
		useSavedCard(): boolean {
			if (!active?.canUseSavedCard) return false;
			deps.openVaultRequest(active.requestId);
			return true;
		},
		handBack(): boolean {
			if (!active) return false;
			const requestId = active.requestId;
			active = null;
			deps.closeViewer?.();
			deps.openVaultRequest(requestId);
			return true;
		}
	};
}
