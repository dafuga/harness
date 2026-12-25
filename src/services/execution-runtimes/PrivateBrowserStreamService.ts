import { randomUUID } from 'node:crypto';
import { RemoteFailure } from '../../../packages/remote/src/models/networking-security/Remote.types';
import type {
	RemoteBrowserInputResult,
	RemoteBrowserStatus,
	RemoteBrowserView
} from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { RemoteBrowserValidator } from '../../../packages/remote/src/validators/networking-security/RemoteBrowserValidator';
import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig,
	PrivateBrowserViewerLink
} from './PrivateBrowserStreamService.types';
import { PageControl } from './private-browser-stream-service/PageControl';
import { endSession } from './private-browser-stream-service/endSession';
import { streamStatus, streamView } from './private-browser-stream-service/streamStatus';
import { watchSilence } from './private-browser-stream-service/watchSilence';

/**
 * Shows the private browser to approved devices and lets one of them take control. It checks every
 * call itself, takes neither the Hub's nor the relay's word for a device, and keeps no picture and no
 * input. The page of a web viewer still comes from the Hub: see the runbook for what that means.
 */
export class PrivateBrowserStreamService {
	private readonly check = new RemoteBrowserValidator();
	private readonly control: PageControl;
	private readonly open = new Set<PrivateBrowserHolder>();
	private readonly unwatch: () => void;

	constructor(private readonly config: PrivateBrowserStreamConfig) {
		this.control = new PageControl(config);
		this.unwatch = watchSilence(config, this.open, (at) => this.control.drop(at));
	}

	/** `deviceId` is the identity the sealed channel proved, never one a caller names. */
	connect(deviceId: string): PrivateBrowserViewerLink {
		const holder = randomUUID();
		const at = { deviceId, holder, taking: false, closed: false, sequence: 0, seen: Date.now() };
		this.open.add(at);
		return {
			call: (method, input) => this.call(at, method, input),
			close: () => this.end(at)
		};
	}

	/** Part of the gate's cleanup. */
	release(): Promise<void> {
		return this.control.release();
	}

	/** The iPhone opened a new session. */
	opened(): void {
		this.control.fresh();
	}

	async close(): Promise<void> {
		this.unwatch();
		await Promise.all([...this.open].map((at) => this.end(at)));
	}

	private async call(
		at: PrivateBrowserHolder,
		method: string,
		input: Record<string, unknown>
	): Promise<unknown> {
		await this.admit(at);
		at.seen = Date.now();
		switch (method) {
			case 'browserStatus':
				this.check.empty(input);
				return this.status(at);
			case 'browserFrame':
				return this.frame(at, this.check.after(input));
			case 'browserControl':
				return this.change(at, input);
			case 'browserInput':
				return this.input(at, input);
			case 'browserReload':
				this.check.empty(input);
				this.require(this.control.has(at));
				await this.control.reopen(at);
				return this.status(at);
			case 'browserEnd':
				this.check.empty(input);
				return this.finish(at);
			default:
				throw new RemoteFailure('method-denied');
		}
	}

	private async frame(at: PrivateBrowserHolder, after: number): Promise<RemoteBrowserView> {
		const view = await streamView(this.config, this.control, at, after);
		await this.admit(at);
		return view;
	}

	private async change(at: PrivateBrowserHolder, input: unknown): Promise<RemoteBrowserStatus> {
		const wanted = this.check.control(input);
		if (wanted.action === 'take') this.require(await this.control.take(at, wanted.size));
		else {
			this.require(at.lease === wanted.lease && this.control.has(at));
			if (wanted.action === 'handBack') await this.control.handBack(at);
			else this.require(this.config.gate.extend(wanted.lease, at.holder));
		}
		return this.status(at);
	}

	private async input(at: PrivateBrowserHolder, input: unknown): Promise<RemoteBrowserInputResult> {
		const batch = this.check.inputs(input);
		this.require(at.lease === batch.lease && this.control.has(at));
		const accepted = await this.control.input(at, batch);
		this.require(accepted !== undefined);
		return { accepted: accepted === true };
	}

	private async finish(at: PrivateBrowserHolder): Promise<RemoteBrowserStatus> {
		const saved = await endSession(this.config, this.control, at);
		if (saved === undefined) throw new RemoteFailure('method-denied');
		return { state: 'ended', address: '', saved };
	}

	private status(at: PrivateBrowserHolder): Promise<RemoteBrowserStatus> {
		return streamStatus(this.config, this.control, at);
	}

	private async admit(at: PrivateBrowserHolder): Promise<void> {
		if (!at.closed && this.config.approved(at.deviceId)) return;
		await this.end(at);
		throw new RemoteFailure('revoked');
	}

	private require(allowed: boolean): void {
		if (!allowed) throw new RemoteFailure('method-denied');
	}

	private async end(at: PrivateBrowserHolder): Promise<void> {
		at.closed = true;
		this.open.delete(at);
		await this.control.drop(at);
	}
}
