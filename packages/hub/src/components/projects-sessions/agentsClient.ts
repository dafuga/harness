// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as AgentsData from '../../lib/data/AgentsData';

export type ReadAgentsQuery = Parameters<typeof AgentsData.listAgents>[2];
export type ReadAgentsResult = Awaited<ReturnType<typeof AgentsData.listAgents>>;
export const readAgents = (
	api: BrowserApi,
	query: ReadAgentsQuery = {}
): Promise<ReadAgentsResult> =>
	api.get(
		'/api/agents',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
