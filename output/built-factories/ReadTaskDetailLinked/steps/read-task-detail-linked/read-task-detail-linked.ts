// Browser only. LinkedReadsService owns the encrypted channel and validates Mac payloads.
import type { LinkedReadsService } from '../../../../../packages/hub/src/services/networking-security/LinkedReadsService';

export async function executeReadTaskDetailLinked(
	itemId: string,
	client: Pick<LinkedReadsService, 'taskDetail'>
) {
	const invalid = { state: 'tracker-unreadable' as const };
	if (!itemId.trim() || itemId.length > 200) return invalid;
	const result = await client.taskDetail(itemId);
	if (result.state !== 'ready') return result;
	const task = result.value.task;
	return task && (task.card.row.itemId !== itemId || (task.ask && task.ask.itemId !== itemId))
		? invalid
		: result;
}
