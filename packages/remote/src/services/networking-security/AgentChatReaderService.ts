// @harness-uid u_flgzwjdv5p
import { SealedError } from '../../models/networking-security/SealedError';
import { fromBase64Url } from '../../utils/networking-security/remoteBytes';
import { openSealedAgentChat } from '../../utils/networking-security/sealedAgentChat';
import type {
	AgentChatPageCursor,
	SealedAgentChatRow
} from '../../utils/networking-security/sealedAgentChat.types';
import { sealedRecordHeader } from '../../utils/networking-security/sealedRecord';
import type {
	AgentChatReaderOptions,
	AgentChatSearchMatch,
	OpenAgentChatPage,
	OpenAgentChatRow,
	OpenAgentChatThread
} from './AgentChatReaderService.types';

const cacheLimit = 200;
const envelopeLimit = 180_000;
const deliveryStatuses = new Set(['queued', 'delivered', 'refused', 'unconfirmed']);

function storedRow(row: SealedAgentChatRow): SealedAgentChatRow {
	const { chatId, id, sequence, delivery, envelope } = row;
	if (!Number.isSafeInteger(sequence) || sequence < 1 || envelope.length > envelopeLimit)
		throw new SealedError('Invalid chat page record.');
	if (delivery != null && !deliveryStatuses.has(delivery))
		throw new SealedError('Invalid chat delivery state.');
	return { chatId, id, sequence, delivery, envelope };
}

function searchableText(row: OpenAgentChatRow): string {
	return 'text' in row.content ? row.content.text : '';
}

function normalized(value: string): string {
	return value.normalize('NFKC').toLowerCase();
}

/** Opens chat records only on an unlocked device and searches its already-decrypted view. */
export class AgentChatReaderService {
	constructor(private readonly options: AgentChatReaderOptions) {}

	async readCached(chatId: string): Promise<OpenAgentChatRow[]> {
		this.options.signal.throwIfAborted();
		const rows = await this.options.cache.read(chatId);
		return this.open(chatId, rows.slice(0, cacheLimit).map(storedRow));
	}

	async fetchPage(chatId: string, cursor: AgentChatPageCursor = {}): Promise<OpenAgentChatPage> {
		const { source, cache, signal } = this.options;
		signal.throwIfAborted();
		const page = await source.read(chatId, cursor);
		const sealed = page.messages.map(storedRow);
		const rows = await this.open(chatId, sealed);
		if (sealed.length) await cache.merge(chatId, sealed, cacheLimit);
		signal.throwIfAborted();
		return { rows, more: page.more };
	}

	search(threads: OpenAgentChatThread[], query: string): AgentChatSearchMatch[] {
		this.options.signal.throwIfAborted();
		const term = normalized(query.trim());
		if (!term) return [];
		return threads
			.flatMap(({ chatId, title, rows }) => {
				const titleMatches = normalized(title).includes(term);
				return rows
					.filter((row) => titleMatches || normalized(searchableText(row)).includes(term))
					.map((row) => ({ chatId, title, row }));
			})
			.sort((left, right) => right.row.at - left.row.at);
	}

	private async open(chatId: string, rows: SealedAgentChatRow[]): Promise<OpenAgentChatRow[]> {
		const { keysForEpoch, signal } = this.options;
		signal.throwIfAborted();
		const result = await Promise.all(
			rows.map(async (row) => {
				const { epoch } = sealedRecordHeader(fromBase64Url(row.envelope));
				const keys = await keysForEpoch(epoch);
				if (!keys) throw new SealedError('Chat keys are unavailable for this device.');
				const message = await openSealedAgentChat(keys, chatId, row);
				return { ...message, id: row.id, sequence: row.sequence, delivery: row.delivery };
			})
		);
		signal.throwIfAborted();
		return result;
	}
}
