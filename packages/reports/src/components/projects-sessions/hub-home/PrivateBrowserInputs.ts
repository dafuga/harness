import {
	browserLimits,
	type RemoteBrowserInput,
	type RemoteBrowserInputResult
} from '../../../../../remote/src/index';
import type { PrivateBrowserLink } from './PrivateBrowserLink';

const bound = (value: number) => Math.max(-5000, Math.min(5000, value));

/** Joins what can be joined, so slow links get fewer and newer events. */
function joined(events: RemoteBrowserInput[], next: RemoteBrowserInput): RemoteBrowserInput[] {
	const last = events.at(-1);
	const before = events.slice(0, -1);
	if (last?.type === 'scroll' && next.type === 'scroll')
		return [...before, { ...next, dx: bound(last.dx + next.dx), dy: bound(last.dy + next.dy) }];
	if (last?.type === 'text' && next.type === 'text') {
		const text = last.text + next.text;
		if (text.length <= browserLimits.textLength) return [...before, { type: 'text', text }];
	}
	return events.length < browserLimits.inputEvents ? [...events, next] : events;
}

/**
 * What a person did and the computer has not received yet. All of it is for one page and one time of
 * control. One batch is out at a time, and none is ever sent twice.
 */
export class PrivateBrowserInputs {
	private page = '';
	private lease = '';
	private events: RemoteBrowserInput[] = [];
	private sequence = 0;
	private sending?: Promise<void>;

	constructor(
		private readonly link: () => PrivateBrowserLink | undefined,
		private readonly failed: () => void
	) {}

	add(lease: string, page: string, event: RemoteBrowserInput): void {
		if (lease !== this.lease) this.sequence = 0;
		if (lease !== this.lease || page !== this.page) this.events = [];
		Object.assign(this, { lease, page });
		this.events = joined(this.events, event);
		void this.sent();
	}

	clear(): void {
		this.events = [];
	}

	/** Settles when nothing is left to send. */
	sent(): Promise<void> {
		return (this.sending ??= this.send().finally(() => (this.sending = undefined)));
	}

	private async send(): Promise<void> {
		while (this.events.length) {
			const { lease, page, events } = this;
			this.events = [];
			const input = { lease, sequence: ++this.sequence, page, events };
			try {
				const answer = await this.link()?.request('browserInput', input);
				// Another page opened first. What was meant for the old one is not typed into it.
				if (!(answer as RemoteBrowserInputResult).accepted) this.clear();
			} catch {
				// The computer may have used it already. Sending it again could press something twice.
				this.clear();
				this.failed();
			}
		}
	}
}
