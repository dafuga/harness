import type { RemoteBrowserStatus, RemoteBrowserView } from '../../../../../remote/src/index';
import type {
	PrivateBrowserConnect,
	PrivateBrowserLinkEvents,
	PrivateBrowserPeer,
	PrivateBrowserTarget
} from './PrivateBrowserViewer.types';

export type PrivateBrowserMethod = Parameters<PrivateBrowserPeer['request']>[0];

/** One connection to the browser's computer. It asks for the newest picture until it ends. */
export class PrivateBrowserLink {
	private peer?: PrivateBrowserPeer;
	private readonly stop = new AbortController();
	/** Rises with every request to change something, so an older picture cannot undo it on screen. */
	private changes = 0;

	constructor(private readonly events: PrivateBrowserLinkEvents) {}

	get live(): boolean {
		return !this.stop.signal.aborted;
	}

	async open(target: PrivateBrowserTarget, connect: PrivateBrowserConnect): Promise<void> {
		const { signal } = this.stop;
		const code = (value?: string) => {
			if (this.live) this.events.code(value);
		};
		try {
			const peer = await connect(target, { signal, code, lost: () => this.lose() });
			if (!this.live) return peer.close();
			this.peer = peer;
			await this.watch(peer);
		} catch {
			this.lose();
		}
	}

	request(method: PrivateBrowserMethod, input: Record<string, unknown>): Promise<unknown> {
		return this.peer?.request(method, input) ?? Promise.reject(new Error('Not connected.'));
	}

	/** The computer's answer, or undefined when this connection ended meanwhile. */
	async change(
		method: PrivateBrowserMethod,
		input: Record<string, unknown>
	): Promise<RemoteBrowserStatus | undefined> {
		this.changes++;
		const status = (await this.request(method, input)) as RemoteBrowserStatus;
		return this.live ? status : undefined;
	}

	/** Gives control back first. If that message is lost, the computer stops the agent. */
	close(lease?: string): void {
		const { peer } = this;
		const last = lease && peer?.request('browserControl', { action: 'handBack', lease });
		this.stop.abort();
		if (last) void last.catch(() => undefined).then(() => peer?.close());
		else peer?.close();
	}

	private async watch(peer: PrivateBrowserPeer): Promise<void> {
		while (this.live) {
			const { changes } = this;
			const after = this.events.after();
			const view = (await peer.request('browserFrame', { after })) as RemoteBrowserView;
			if (!this.live) return;
			const idleMs = changes === this.changes ? this.events.view(view) : 0;
			if (idleMs === undefined) return;
			if (!view.frame) await new Promise((next) => setTimeout(next, idleMs));
		}
	}

	private lose(): void {
		if (!this.live) return;
		this.events.lost();
		this.close();
	}
}
