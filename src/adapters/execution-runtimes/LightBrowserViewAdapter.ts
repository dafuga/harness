import { z } from 'zod';
import type {
	RemoteBrowserFrame,
	RemoteBrowserInput,
	RemoteBrowserSize
} from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserView } from '../../services/execution-runtimes/PrivateBrowserStreamService.types';
import type { CardFormGuardHooks } from '../../utils/execution-runtimes/savedCardFormGuard.types';
import type { LightBrowserAsk, LightBrowserViewConfig } from './LightBrowserViewAdapter.types';
import { LineChannel } from './light-browser-view-adapter/LineChannel';

/** Each connection starts a process in the container, so they are reused and few. */
const connections = 8;
const answerMs = 30_000;
const part = z.number().min(0).max(1);
const side = z.number().int().min(1).max(4_000);
const frameReply = z.strictObject({
	page: z.string().regex(/^[a-f0-9]{16}$/u),
	sequence: z.number().int().nonnegative(),
	width: side,
	height: side,
	data: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/u)
});
const statusReply = z.strictObject({
	address: z.string(),
	failed: z.boolean(),
	field: z.strictObject({ secret: z.boolean(), top: part, bottom: part }).nullable()
});
const cardFormReply = z.strictObject({
	pageUrl: z.string().max(2_048),
	pageToken: z.string().min(1).max(256),
	fields: z.array(
		z.strictObject({
			role: z.enum(['card-number', 'expiry-month', 'expiry-year', 'security-code']),
			name: z.string().min(1).max(128),
			inIframe: z.boolean(),
			frameOrigin: z.string().max(2_048)
		})
	),
	merchant: z.string().max(160).optional(),
	amount: z.string().max(64).optional()
});
const reply = z.union([
	z.strictObject({ ok: z.unknown() }),
	z.strictObject({ error: z.enum(['refused', 'page-changed']) })
]);

/** The open page, reached over the private socket that both browsers answer on. It keeps no picture. */
export class LightBrowserViewAdapter implements PrivateBrowserView {
	private readonly free: LineChannel[] = [];
	private readonly open = new Set<LineChannel>();

	constructor(private readonly config: LightBrowserViewConfig) {}

	async frame(after: number): Promise<RemoteBrowserFrame | null> {
		return frameReply.nullable().parse(await this.done('frame', { after }));
	}

	async status(): ReturnType<PrivateBrowserView['status']> {
		const { address, field, failed } = statusReply.parse(await this.done('status'));
		return { address, ...(field && { field }), ...(failed && { failed }) };
	}

	async size({ width, height }: RemoteBrowserSize): Promise<void> {
		await this.done('size', { width, height });
	}

	async input(page: string, event: RemoteBrowserInput): Promise<boolean> {
		const answer = await this.ask('input', { page, events: [event] });
		if ('error' in answer && answer.error === 'page-changed') return false;
		return this.accept(answer) === null;
	}

	/** Reads the top-frame payment form snapshot from the light browser and clears fields on drift. */
	cardFormGuard(): CardFormGuardHooks {
		return {
			readSnapshot: async () => cardFormReply.parse(await this.done('card-form')),
			clearFields: async () => {
				await this.done('clear-card-fields');
			}
		};
	}

	close(): void {
		for (const channel of this.open) channel.close();
		this.open.clear();
		this.free.length = 0;
	}

	private async done(ask: LightBrowserAsk, values: object = {}): Promise<unknown> {
		return this.accept(await this.ask(ask, values));
	}

	private accept(answer: z.infer<typeof reply>): unknown {
		if ('error' in answer) throw new Error('The browser refused the request.');
		return answer.ok;
	}

	private async ask(ask: LightBrowserAsk, values: object): Promise<z.infer<typeof reply>> {
		const channel = this.channel();
		try {
			const answer = await channel.ask({ ask, ...values }, this.config.timeoutMs ?? answerMs);
			return reply.parse(answer);
		} finally {
			if (channel.closed) this.open.delete(channel);
			else this.free.push(channel);
		}
	}

	private channel(): LineChannel {
		for (let free = this.free.pop(); free; free = this.free.pop()) {
			if (!free.closed) return free;
			this.open.delete(free);
		}
		if (this.open.size >= connections) throw new Error('Too many browser requests.');
		const channel = new LineChannel(this.config.connect());
		this.open.add(channel);
		return channel;
	}
}

export type { LightBrowserViewConfig } from './LightBrowserViewAdapter.types';
