// @harness-uid u_b9fctv9t4p
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeShowsDecision } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import { coalesced } from '$reports/lib/projects-sessions/realtime/coalesced';
import {
	homeSnapshotFreshness,
	readHomeSnapshotCache,
	saveHomeSnapshotCache
} from '$reports/utils/projects-sessions/homeSnapshotCache';
import type { DesktopBridge } from '../../../models/development-tooling/DesktopBridge.types';

/** The renderer's Home reading in the Electron profile of the current Hub account. */
export function desktopHomeReading(
	actor: () => string | undefined,
	bridge: () => DesktopBridge | undefined
) {
	let home = $state.raw<OwnerHomeSnapshot | null>(null);
	let settled = $state(false);
	let now = $state(Date.now());
	let savedAt = $state<number | null>(null);
	let updating = $state(false);
	let fresh = $state(false);
	let account: string | undefined;
	let active = false;
	const current = () => active && account === actor();
	const refresh = coalesced(async () => {
		const snapshot = await bridge()
			?.homeSnapshot?.()
			.catch(() => null);
		if (!current()) return;
		now = Date.now();
		settled = true;
		fresh = snapshot?.overview.status === 'ready';
		if (snapshot && fresh) {
			home = snapshot;
			savedAt = now;
			if (account) saveHomeSnapshotCache({ account, at: now, snapshot, controlled: [] });
		} else if (savedAt === null) home = snapshot ?? null;
	});

	async function read() {
		if (!current()) return;
		updating = true;
		await refresh();
		if (current()) updating = false;
	}

	async function send(input: HomeChatInput): Promise<HomeChatReceipt> {
		const refused = { id: input.id, status: 'refused' } as const;
		if (!current()) return refused;
		if (!fresh && savedAt !== null && (input.kind === 'answer' || input.armed)) {
			await read();
			if (!current() || !fresh || !homeShowsDecision(home, input)) return refused;
		}
		return (await bridge()?.homeChat?.(input)) ?? refused;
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
		get freshness() {
			return homeSnapshotFreshness(fresh ? null : savedAt, Boolean(home && updating));
		},
		start() {
			active = true;
			account = actor();
			const cached = account ? readHomeSnapshotCache(account) : null;
			if (cached) {
				home = cached.snapshot;
				savedAt = cached.at;
				settled = true;
			}
		},
		stop() {
			active = false;
		},
		read,
		send
	};
}
