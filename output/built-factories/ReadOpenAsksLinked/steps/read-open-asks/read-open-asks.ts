// Browser only. LinkedReadsService owns the encrypted channel and validates Mac payloads.
import type { LinkedReadsService } from '../../../../../packages/hub/src/services/networking-security/LinkedReadsService';

export async function executeReadOpenAsks(client: Pick<LinkedReadsService, 'openAsks'>) {
	const result = await client.openAsks();
	if (result.state !== 'ready') return result;
	const { asks } = result.value;
	if (new Set(asks.map((q) => q.itemId)).size !== asks.length)
		return { state: 'tracker-unreadable' as const };
	return result;
}
