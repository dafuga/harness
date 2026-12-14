// Browser only. LinkedReadsService owns the encrypted channel and validates Mac payloads.
import type { LinkedReadsService } from '../../../../../packages/hub/src/services/networking-security/LinkedReadsService';
import type { HomeTasksPage } from '../../../../../packages/reports/src/lib/projects-sessions/hub-home/homeReads.types';

export async function executeReadTasksBoardLinked(
	page: HomeTasksPage | undefined,
	client: Pick<LinkedReadsService, 'tasksBoard'>
) {
	const invalid = { state: 'tracker-unreadable' as const };
	if (
		page &&
		(!Number.isSafeInteger(page.offset) ||
			page.offset < 0 ||
			!Number.isInteger(page.limit) ||
			page.limit < 1 ||
			page.limit > 50 ||
			!['needs-you', 'todo', 'progress', 'blocked', 'done'].includes(page.column))
	)
		return invalid;
	const read = await (page ? client.tasksBoard(page) : client.tasksBoard());
	if (read.state !== 'ready') return read;
	const { columns } = read.value;
	if (new Set(columns.map((c) => c.column)).size !== columns.length) return invalid;
	if (
		page &&
		(columns.length !== 1 || columns[0].column !== page.column || columns[0].offset !== page.offset)
	)
		return invalid;
	return read;
}
