// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as RemindersData from '../../lib/data/RemindersData';

export type ReadRemindersQuery = Parameters<typeof RemindersData.listReminders>[2];
export type ReadRemindersResult = Awaited<ReturnType<typeof RemindersData.listReminders>>;
export const readReminders = (
	api: BrowserApi,
	query: ReadRemindersQuery = {}
): Promise<ReadRemindersResult> =>
	api.get(
		'/api/reminders',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
