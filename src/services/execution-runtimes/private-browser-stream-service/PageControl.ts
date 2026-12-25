import {
	browserPage,
	type RemoteBrowserInputs,
	type RemoteBrowserSize,
	type RemoteBrowserStatus
} from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig
} from '../PrivateBrowserStreamService.types';

/** Taking, using and ending control of the page. Every step asks the gate again. */
export class PageControl {
	/** Why the agent is held. Known only for what happened since this executor started. */
	held: NonNullable<RemoteBrowserStatus['held']> = 'start';
	reopening = false;
	/** Counts every time control was taken, so a picture from before is never shown after. */
	turn = 0;
	/** The last connection that had control. Only its device may still see what it left behind. */
	owner?: Pick<PrivateBrowserHolder, 'holder' | 'deviceId'>;
	ending = false;
	private resized = false;
	private typing: Promise<void> = Promise.resolve();

	constructor(private readonly config: PrivateBrowserStreamConfig) {}

	/** True only for the connection that took control, and only while it lasts. */
	has(at: PrivateBrowserHolder): boolean {
		return at.lease !== undefined && this.config.gate.permitsInput(at.lease, at.holder);
	}

	async take(at: PrivateBrowserHolder, size: RemoteBrowserSize): Promise<boolean> {
		if (this.ending || at.taking || this.has(at)) return false;
		at.blind = this.config.gate.status() !== 'ready' && !this.left(at);
		at.taking = true;
		this.turn += 1;
		const receipt = await this.config.gate
			.request(at.holder, () => this.resize(size))
			.finally(() => (at.taking = false));
		if (!receipt) return false;
		Object.assign(at, { lease: receipt.requestId, sequence: 0, size });
		this.owner = { holder: at.holder, deviceId: at.deviceId };
		this.held = 'result';
		// The connection ended while the agent was still stopping.
		if (at.closed) await this.drop(at);
		return this.has(at);
	}

	/** This device had control last. After a restart nobody is known to have had it. */
	left(at: PrivateBrowserHolder): boolean {
		return this.owner?.deviceId === at.deviceId;
	}

	async handBack(at: PrivateBrowserHolder): Promise<void> {
		const { lease } = at;
		if (!lease) return;
		at.lease = undefined;
		await this.config.gate.finish(lease, at.holder);
	}

	/** The person is gone. The agent stays out until someone returns and hands back. */
	async drop(at: PrivateBrowserHolder): Promise<void> {
		const { lease } = at;
		if (!lease) return;
		at.lease = undefined;
		if (await this.config.gate.drop(lease, at.holder)) this.held = 'connection';
	}

	/**
	 * One batch at a time, in order, and the gate is asked before every single event. False when
	 * another page opened, undefined when this connection may not type.
	 */
	async input(
		at: PrivateBrowserHolder,
		{ page, sequence, events }: RemoteBrowserInputs
	): Promise<boolean | undefined> {
		if (sequence <= at.sequence) return undefined;
		at.sequence = sequence;
		const work = this.typing.then(async () => {
			for (const event of events) {
				if (!this.has(at)) return undefined;
				if (!(await this.config.view.input(page, event))) return false;
			}
			return true;
		});
		this.typing = work.then(
			() => undefined,
			() => undefined
		);
		return work;
	}

	/** Harness decides how. The page comes back in the size this person had. */
	async reopen(at: PrivateBrowserHolder): Promise<void> {
		const { switcher, session } = this.config;
		if (!at.lease || this.reopening || this.ending) return;
		this.reopening = true;
		try {
			const outcome = await switcher.person(at.lease, at.holder);
			if (outcome === 'approval-needed') {
				await this.drop(at);
				this.held = 'reload';
				await session.renew();
			}
			if (outcome === 'switched' && at.size && this.has(at)) await this.resize(at.size);
		} finally {
			this.reopening = false;
		}
	}

	/** The gate's cleanup calls this before any check: no input is left, and the agent's size is back. */
	async release(): Promise<void> {
		await this.typing;
		if (!this.resized) return;
		await this.config.view.size(browserPage);
		this.resized = false;
	}

	/** A new session, in the browser's own size. Only a person who asked to reload is still known. */
	fresh(): void {
		this.resized = false;
		if (this.held === 'reload') return;
		this.held = 'start';
		this.owner = undefined;
	}

	private async resize(size: RemoteBrowserSize): Promise<void> {
		this.resized = true;
		await this.config.view.size(size);
	}
}
