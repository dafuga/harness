import {
	browserShownStates,
	type RemoteBrowserFrame,
	type RemoteBrowserInput,
	type RemoteBrowserSize,
	type RemoteBrowserStatus
} from '../../../../../remote/src/index';
import { PrivateBrowserInputs } from './PrivateBrowserInputs';
import { PrivateBrowserLink, type PrivateBrowserMethod } from './PrivateBrowserLink';
import type {
	PrivateBrowserConnect,
	PrivateBrowserTarget,
	PrivateBrowserViewerView
} from './PrivateBrowserViewer.types';

/** The page's picture stays only while the computer still shows this device that page. */
function kept(
	{ state, address }: RemoteBrowserStatus,
	next: RemoteBrowserFrame | null,
	last?: RemoteBrowserFrame
): RemoteBrowserFrame | undefined {
	if (!browserShownStates.includes(state)) return undefined;
	const hidden = (state === 'held' || state === 'taking-control') && !address;
	return next ?? (hidden ? undefined : last);
}

/**
 * One person watching one private browser. It keeps no old picture, and input leaves only while the
 * computer says this device has control.
 */
export class PrivateBrowserSession {
	private link?: PrivateBrowserLink;
	private view: PrivateBrowserViewerView = { state: 'connecting' };
	private readonly inputs = new PrivateBrowserInputs(
		() => this.link,
		() => this.lease && this.show({ ...this.view, failed: true })
	);
	private leaving = false;
	private over = false;
	private readonly asking = new Set<string>();

	constructor(
		private readonly target: PrivateBrowserTarget,
		private readonly connect: PrivateBrowserConnect,
		private readonly changed: (view: PrivateBrowserViewerView) => void
	) {}

	open(): Promise<void> {
		const { lost } = this.view;
		this.link?.close();
		this.show({ state: 'connecting', lost });
		this.link = new PrivateBrowserLink({
			code: (code) => this.show({ state: code ? 'approval' : 'connecting', code, lost }),
			after: () => this.view.frame?.sequence ?? 0,
			view: ({ status, frame }) => {
				this.receive(status, frame);
				if (status.state === 'ended') return undefined;
				return this.lease ? 120 : 400;
			},
			lost: () => this.drop()
		});
		return this.link.open(this.target, this.connect);
	}

	take(size: RemoteBrowserSize): Promise<void> {
		this.show({ ...this.view, state: 'taking-control', failed: false });
		return this.ask('browserControl', { action: 'take', size });
	}

	async extend(): Promise<void> {
		const { lease } = this;
		if (lease) await this.ask('browserControl', { action: 'extend', lease });
	}

	/** What was typed goes first. Input that comes after it would be refused. */
	async handBack(): Promise<void> {
		const { lease } = this;
		if (!lease || this.leaving) return;
		this.leaving = true;
		await this.inputs.sent();
		await this.ask('browserControl', { action: 'handBack', lease });
		this.leaving = false;
	}

	/** Loads the page another way. Harness decides how. */
	reload(): Promise<void> {
		this.inputs.clear();
		this.show({ state: 'preparing' });
		return this.ask('browserReload', {});
	}

	end(): Promise<void> {
		return this.ask('browserEnd', {});
	}

	send(event: RemoteBrowserInput): void {
		const { lease, leaving } = this;
		const page = this.view.frame?.page;
		if (lease && !leaving && page !== undefined) this.inputs.add(lease, page, event);
	}

	/** Leaving the page gives control back. */
	close(): void {
		const { lease } = this;
		if (this.over) return;
		this.over = true;
		this.inputs.clear();
		this.link?.close(lease);
	}

	private get lease(): string | undefined {
		return this.view.state === 'controlling' ? this.view.status?.lease?.id : undefined;
	}

	private receive(status: RemoteBrowserStatus, frame: RemoteBrowserFrame | null = null): void {
		const { state, view, lease } = { ...status, view: this.view, lease: this.lease };
		if (state !== 'controlling') this.inputs.clear();
		const same = view.state === state;
		const ranOut = state === 'checking' && (same ? view.ranOut : !!lease && !this.leaving);
		const picture = kept(status, frame, view.frame);
		this.show({ state, status, frame: picture, failed: same && view.failed, ranOut });
	}

	private async ask(method: PrivateBrowserMethod, input: Record<string, unknown>): Promise<void> {
		const { link } = this;
		const name = `${method}:${String(input.action)}`;
		if (!link || this.asking.has(name)) return;
		this.asking.add(name);
		try {
			const status = await link.change(method, input);
			if (status) this.receive(status);
		} catch {
			if (link.live) this.show({ ...this.view, failed: true });
		} finally {
			this.asking.delete(name);
		}
	}

	private drop(): void {
		const { lost, state } = this.view;
		this.inputs.clear();
		if (state !== 'ended') this.show({ state: 'offline', lost: lost === true || !!this.lease });
	}

	private show(view: PrivateBrowserViewerView): void {
		if (this.over) return;
		this.view = view;
		this.changed(view);
	}
}
