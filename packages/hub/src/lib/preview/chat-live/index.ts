import type {
	HomeMessage,
	HomeChatStatus
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import type { LinkedReadsService } from '../../../services/networking-security/LinkedReadsService';

type Client = Pick<LinkedReadsService, 'chiefMessages' | 'send'>;
type ReadState = Awaited<ReturnType<Client['chiefMessages']>>['state'] | 'idle' | 'loading';
type Delivery = HomeChatStatus | 'idle' | 'sending' | 'not-sent';

/** Older notes have no receipt. Leave their delivery label blank. */
export function mapChiefMessages(messages: readonly HomeMessage[]) {
	return messages.map(({ id, from, text, at, status, messageId, replyTo }) => ({
		id,
		author: from,
		text,
		time: at,
		deliveryState: status ?? '',
		...(messageId !== undefined && { messageId }),
		...(replyTo !== undefined && { replyTo })
	}));
}

/** The wrapper owns the shared link, computer list and session lifetime. */
export function createChatLive(client: Client, close: () => void) {
	return new ChatLive(client, close);
}

class ChatLive {
	private messages: ReturnType<typeof mapChiefMessages> = [];
	private draft = '';
	private generation = 0;
	private state: ReadState = 'idle';
	private outcome: Delivery = 'idle';
	private readonly pending = new Set<string>();

	constructor(
		private readonly client: Client,
		private readonly close: () => void
	) {}

	get delivery() {
		return this.outcome;
	}

	async read(): Promise<ReadState> {
		const generation = ++this.generation;
		this.state = 'loading';
		this.messages = [];
		try {
			const result = await this.client.chiefMessages();
			if (generation !== this.generation) return this.state;
			if (result.state === 'ready') this.messages = mapChiefMessages(result.value.messages);
			this.state = result.state;
		} catch {
			if (generation === this.generation) this.state = 'no-answer';
		}
		return this.state;
	}

	bindings() {
		return {
			messages: this.messages,
			draft: this.draft,
			onDraftChange: (text: string) => {
				this.draft = text;
			},
			sendChiefMessage: () => this.send(),
			close: this.close
		};
	}

	private canSend(text: string) {
		return (
			this.state === 'ready' &&
			text.length > 0 &&
			text.length <= 2000 &&
			this.outcome !== 'sending' &&
			!this.pending.has(text)
		);
	}

	private async send(): Promise<boolean> {
		const draft = this.draft;
		const text = draft.trim();
		if (!this.canSend(text)) return false;
		this.outcome = 'sending';
		this.outcome = await this.deliver(text);
		// A queued or uncertain write may still arrive. Never replay it on this session.
		if (this.outcome === 'queued' || this.outcome === 'unconfirmed') this.pending.add(text);
		if (this.outcome !== 'sent') return false;
		if (this.draft === draft) this.draft = '';
		return true;
	}

	private async deliver(text: string): Promise<HomeChatStatus | 'not-sent'> {
		try {
			const id = crypto.randomUUID();
			const receipt = await this.client.send({
				id,
				agentId: 'cos',
				itemId: 'cos',
				kind: 'message',
				question: null,
				text
			});
			if (!receipt) return 'not-sent';
			return receipt.id === id ? receipt.status : 'unconfirmed';
		} catch {
			return 'unconfirmed';
		}
	}
}
