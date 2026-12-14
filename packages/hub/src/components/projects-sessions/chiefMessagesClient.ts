import type { BrowserApi } from '../../utils/browserApi';
import type * as ChiefMessagesData from '../../lib/data/ChiefMessagesData';

export type ReadChiefMessagesQuery = ChiefMessagesData.ReadChiefMessagesQuery;
export type ReadChiefMessagesResult = ChiefMessagesData.ReadChiefMessagesResult;

export const readChiefMessages = (
	api: BrowserApi,
	query: ReadChiefMessagesQuery = {}
): Promise<ReadChiefMessagesResult> =>
	api.get(
		'/api/chief/messages',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
