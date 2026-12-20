// @harness-uid u_ppvcb4vola
import type { RemoteAccountComputer } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import type { TrackerAttachmentDocument } from '../../../../../src/utils/projects-sessions/trackerAttachment.types';
import { trackerAttachmentDocumentSchema } from '../../../../../src/utils/projects-sessions/trackerAttachmentDocumentBytes';
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { RemoteFailure } from '../../../../remote/src/index';
import { taskUndo, homeChatReceipt, showsHomeChatTarget } from './linkedHomeChat';
import { completeHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import { mergeHomeSnapshots } from '$reports/components/projects-sessions/hub-home/hubHomeMerge';
import { parseLinkedHome } from '../../routes/api/hub-home/homeLivePayload';
import type { BrowserApi } from '../../utils/browserApi';
import { browserDeviceKeys } from '../../utils/networking-security/browserDeviceKeys';
import { BrowserComputerService } from './BrowserComputerService';
import type { Connect, LinkedHome } from './LinkedHomeService.types';

export type { LinkedHome } from './LinkedHomeService.types';

const hosts = '/api/remote/hosts';
const readMs = 15_000;
const writeMs = 20_000;
const parallel = 6;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('timeout')), ms);
		work.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

function summarize(
	results: (OwnerHomeSnapshot | null)[],
	count: number,
	online: number,
	listed: boolean
): LinkedHome {
	const snapshots = results.filter((entry): entry is OwnerHomeSnapshot => entry !== null);
	return {
		linked: count,
		answered: snapshots.length,
		snapshot:
			snapshots.length === online ? mergeHomeSnapshots(snapshots.map(completeHomeSnapshot)) : null,
		...(!listed && { unlisted: true as const })
	};
}

async function personalRequest(
	open: Map<string, BrowserComputerService>,
	shown: Map<string, OwnerHomeSnapshot>,
	input: Record<string, unknown>
) {
	const unavailable = { version: 1, status: 'unavailable' };
	const eligible = () =>
		[...open].filter(([id, link]) => shown.has(id) && link.offersPersonalTasks);
	const links = eligible();
	if (links.length !== 1) return unavailable;
	const [id, link] = links[0];
	const result = await within(link.personalTasks(input), writeMs).catch(() => unavailable);
	return open.get(id) === link &&
		shown.has(id) &&
		link.offersPersonalTasks &&
		eligible().length === 1
		? result
		: unavailable;
}

/**
 * Home for a signed-in account: every online computer linked to it is asked for what runs
 * there, over the same end-to-end encrypted device connection as the Devices page, with no
 * click. Each connection is kept for the next read and closed with the page.
 */
export class LinkedHomeService {
	private readonly open = new Map<string, BrowserComputerService>();
	private readonly shown = new Map<string, OwnerHomeSnapshot>();
	private pending?: Promise<LinkedHome>;
	private closed = false;
	private readonly undo = taskUndo();

	constructor(
		private readonly api: BrowserApi,
		private readonly actor: string,
		private readonly create: Connect = (hostId) =>
			new BrowserComputerService(this.api, () => browserDeviceKeys(this.actor, hostId))
	) {}

	read(): Promise<LinkedHome> {
		return (this.pending ??= this.load().finally(() => {
			this.pending = undefined;
		}));
	}

	private async load(): Promise<LinkedHome> {
		const listed = await this.computers();
		const computers = listed ?? [];
		const online = computers.filter((computer) => computer.online).slice(0, parallel);
		const results = await Promise.all(
			online.map(async (computer) => {
				const snapshot = await this.ask(computer.hostId);
				return snapshot?.overview.status === 'ready' ? snapshot : null;
			})
		);
		this.shown.clear();
		for (const [index, snapshot] of results.entries())
			if (snapshot) this.shown.set(online[index].hostId, completeHomeSnapshot(snapshot));
		return summarize(results, computers.length, online.length, !!listed);
	}

	/** Once a computer may have received the message, no other path is tried. */
	async chat(message: HomeChatInput): Promise<HomeChatReceipt | null> {
		for (const [hostId, snapshot] of this.shown) {
			const link = this.open.get(hostId);
			if (!this.undo.allows(hostId, message)) continue;
			if (!link || !showsHomeChatTarget(snapshot, message)) continue;
			try {
				const reply = await within(link.chat(message), writeMs);
				const receipt = homeChatReceipt(message, reply);
				return this.undo.track(hostId, message, receipt);
			} catch (cause) {
				if (cause instanceof RemoteFailure && cause.code === 'method-denied') continue;
				this.drop(hostId, link);
				return { id: message.id, status: 'unconfirmed' };
			}
		}
		return null;
	}

	/** Read from a linked computer that showed this document on an open ask. */
	async readDocument(id: string): Promise<TrackerAttachmentDocument | null> {
		for (const [hostId, snapshot] of this.shown) {
			const link = this.open.get(hostId);
			const ask = snapshot.openAsks?.find((entry) =>
				entry.attachments?.some((attachment) => attachment.id === id && attachment.bytes > 0)
			);
			if (!link || !ask) continue;
			const value = await within(link.readDocument(ask.itemId, id), readMs).catch(() => null);
			if (this.closed) return null;
			const document = trackerAttachmentDocumentSchema.safeParse(value);
			if (document.success) return document.data;
		}
		return null;
	}

	async personalTasks(input: Record<string, unknown>) {
		// A cold board can open while the Mac is still attaching. Never defer a write.
		if (!this.closed && !this.shown.size && input.action === 'list')
			await this.read().catch(() => null);
		return personalRequest(this.open, this.shown, input);
	}
	close(): void {
		this.closed = true;
		for (const link of this.open.values()) link.close();
		this.open.clear();
		this.shown.clear();
	}

	private async computers(): Promise<RemoteAccountComputer[] | null> {
		try {
			const reply = await this.api.get<{ computers: RemoteAccountComputer[] }>(hosts, {
				linked: '1'
			});
			return reply.computers;
		} catch (error) {
			// Remote access being off is a real "none linked"; any other failure leaves it unknown.
			return (error as { code?: string }).code === 'remote-disabled' ? [] : null;
		}
	}

	private async ask(hostId: string): Promise<OwnerHomeSnapshot | null> {
		if (this.closed) return null;
		const link = this.open.get(hostId) ?? this.create(hostId);
		this.open.set(hostId, link);
		try {
			const value = await within(
				link.home(hostId, () => this.drop(hostId, link)),
				readMs
			);
			return this.closed ? null : (parseLinkedHome(value) as OwnerHomeSnapshot);
		} catch {
			this.drop(hostId, link);
			return null;
		}
	}

	private drop(hostId: string, link: BrowserComputerService): void {
		link.close();
		if (this.open.get(hostId) === link) this.open.delete(hostId);
	}
}
