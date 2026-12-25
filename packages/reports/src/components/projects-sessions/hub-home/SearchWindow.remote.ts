import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import type {
	SearchFactoryDeps,
	SearchRemoteResponse
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';

const read = readHub({ cache: 'default' });

/** Calls GET /api/search via fetch; throws on error or non-OK so SearchFactory fails closed. */
export function createHubSearchRemote(
	fetcher: typeof fetch = fetch
): NonNullable<SearchFactoryDeps['searchRemote']> {
	return async ({ text, kind, limitPerKind }) => {
		const params = new URLSearchParams({ q: text, kind: kind ?? 'all' });
		if (limitPerKind) params.set('limit', String(limitPerKind));
		const reply = await read(`/api/search?${params.toString()}`, {
			send: (address, init) =>
				fetcher(address, { ...init, headers: { accept: 'application/json' } })
		});
		if (!reply.ok) throw new Error(`Search request failed (${reply.status})`);
		const { data } = reply;
		if (!data || typeof data !== 'object') throw new Error('Invalid search response');
		return data as SearchRemoteResponse;
	};
}
