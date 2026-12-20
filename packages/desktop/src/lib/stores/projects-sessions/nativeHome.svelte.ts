// @harness-uid u_f7d4pebcre
import { getContext, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type {
	HomeChatReceipt,
	OwnerHomeSnapshot,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { RealtimeState } from '$reports/lib/projects-sessions/realtime/realtime.types';
import type { LoadSpecDocument } from '$shared/explorer-ui/explorer-kit/SpecDocumentView.types';
import { followTrackerSource } from '../../development-tooling/tracker-inbox/followTrackerSource';
import { ProjectSyncService } from '../../../services/projects-sessions/ProjectSyncService';
import { createDesktopHomeReadingStore } from './desktopHomeReading.svelte';
import type { NativeHomeReader, NativeHomeStore } from './nativeHome.svelte.types';

export type { NativeHomeReader, NativeHomeStore } from './nativeHome.svelte.types';

const contextKey = Symbol('native-home');

/** The attached document of an open question, read from the Tracker item that asked it. */
function documentLoader(
	reader: () => NativeHomeReader,
	home: () => OwnerHomeSnapshot | null
): LoadSpecDocument {
	return async ({ id, kind }) => {
		if (kind === 'design') {
			const canvas = await reader().design?.({ id });
			return canvas ? { canvas } : null;
		}
		const attached = (entry: { id: string }) => entry.id === id;
		const ask = (home()?.openAsks ?? []).find((entry) => (entry.attachments ?? []).some(attached));
		return ask ? askDocument(reader().inbox, ask.itemId, attached) : null;
	};
}

async function askDocument(
	inbox: NativeHomeReader['inbox'],
	itemId: string,
	attached: (entry: { id: string }) => boolean
) {
	const detail = await inbox?.detail(itemId);
	return detail?.value?.flag?.attachments?.find(attached)?.content ?? null;
}

/** Reads now, then on the interval and on every change the inbox pushes. */
function follow(
	source: NativeHomeReader['inbox'],
	sync: ProjectSyncService,
	linked: (state: RealtimeState) => void
) {
	sync.start();
	void sync.sync();
	const stop = source && followTrackerSource(source, { refresh: () => sync.sync(), state: linked });
	return () => {
		stop?.();
		sync.stop();
	};
}

/** A sent message is confirmed or refused once; its receipt stays for the open chat to ask for. */
function chatActions(
	sendMessage: (input: Parameters<SendHomeChat>[0]) => Promise<HomeChatReceipt> | undefined,
	sent: () => void
) {
	const receipts = new SvelteMap<string, HomeChatReceipt>();
	const send: SendHomeChat = async (input) => {
		const result = (await sendMessage(input)) ?? { id: input.id, status: 'refused' as const };
		receipts.set(result.id, result);
		sent();
		return result;
	};
	const receipt = async (id: string): Promise<HomeChatReceipt> =>
		receipts.get(id) ?? { id, status: 'unconfirmed' };
	return { send, receipt };
}

function uncachedHomeReading(reader: () => NativeHomeReader) {
	let home = $state.raw<OwnerHomeSnapshot | null>(null);
	let settled = $state(false);
	let now = $state(Date.now());
	let active = false;
	async function read() {
		const snapshot = await reader()
			.read()
			.catch(() => null);
		if (!active) return;
		home = snapshot ?? null;
		settled = true;
		now = Date.now();
	}
	return {
		get home() {
			return home;
		},
		get settled() {
			return settled;
		},
		get now() {
			return now;
		},
		freshness: undefined,
		read,
		start: () => void (active = true),
		stop: () => void (active = false),
		send: (input: Parameters<SendHomeChat>[0]) => reader().send?.(input)
	};
}

/**
 * One reading of this device's Home, shared by the Home page and the agents dock on every page.
 * It reads while started: at once, on a pushed Tracker change, on return and on an interval.
 */
function personalTasksCall(reader: () => NativeHomeReader, accountId?: () => string | undefined) {
	const account = accountId?.();
	const call = reader().personalTasks;
	if (!account || !call) return undefined;
	return async (input: Record<string, unknown>) => {
		const unavailable = { version: 1, status: 'unavailable' };
		if (accountId?.() !== account) return unavailable;
		const result = await call(input);
		return accountId?.() === account ? result : unavailable;
	};
}

export function createNativeHomeStore(
	reader: () => NativeHomeReader,
	accountId?: () => string | undefined
) {
	const reading = accountId
		? createDesktopHomeReadingStore(accountId, reader)
		: uncachedHomeReading(reader);
	let link = $state<RealtimeState | null>(null);
	/** Pages now showing in the Home style, so the dock follows their light or dark scheme. */
	let pages = $state(0);
	const sync = new ProjectSyncService({ refresh: reading.read });
	function start() {
		reading.start();
		const stop = follow(reader().inbox, sync, (state) => (link = state));
		return () => (reading.stop(), stop());
	}
	return {
		get home() {
			return reading.home;
		},
		get settled() {
			return reading.settled;
		},
		get now() {
			return reading.now;
		},
		get freshness() {
			return reading.freshness;
		},
		get link() {
			return link;
		},
		get onSchemePage() {
			return pages > 0;
		},
		/** Marks a page that follows the color scheme as showing, until the returned call. */
		showSchemePage() {
			pages++;
			return () => void pages--;
		},
		sync: () => sync.sync(),
		start,
		...chatActions(
			(input) => reading.send(input),
			() => void sync.sync()
		),
		get personalTasks() {
			return personalTasksCall(reader, accountId);
		},
		loadDocument: documentLoader(reader, () => reading.home)
	};
}

export function provideNativeHome(store: NativeHomeStore): NativeHomeStore {
	return setContext(contextKey, store);
}

/** The reading the app shell shares, or nothing where a component is shown on its own. */
export function sharedNativeHome(): NativeHomeStore | undefined {
	return getContext<NativeHomeStore | undefined>(contextKey);
}
