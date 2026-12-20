import type {
	SearchFactoryDeps,
	SearchRemoteResponse
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';

/** Calls GET /api/search via fetch; throws on error or non-OK so SearchFactory fails closed. */
export function createHubSearchRemote(
	fetcher: typeof fetch = fetch
): NonNullable<SearchFactoryDeps['searchRemote']> {
	return async ({ text, kind, limitPerKind }) => {
		const params = new URLSearchParams({ q: text, kind: kind ?? 'all' });
		if (limitPerKind) params.set('limit', String(limitPerKind));
		const response = await fetcher(`/api/search?${params.toString()}`, {
			method: 'GET',
			headers: { accept: 'application/json' },
			credentials: 'same-origin'
		});
		if (!response.ok) throw new Error(`Search request failed (${response.status})`);
		const data = (await response.json()) as unknown;
		if (!data || typeof data !== 'object') throw new Error('Invalid search response');
		return data as SearchRemoteResponse;
	};
}
