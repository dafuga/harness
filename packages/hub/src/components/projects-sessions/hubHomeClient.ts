// @harness-uid u_kqbmr6buaf
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { BrowserApi } from '../../utils/browserApi';
import type { ReadHomeResult } from '$reports/components/projects-sessions/hub-home/hubHomeView.types';

import registry from '../../../../../designs/page-operations.json';
import { browserApi } from '../../routes/browserApi';
import {
	pageOperations,
	projectFields
} from '../../../../engine/src/lib/development-tooling/pageAccess';
export function selectSnapshot(
	data: OwnerHomeSnapshot,
	fields: readonly string[]
): OwnerHomeSnapshot {
	return {
		overview: { status: 'unavailable' },
		agents: [],
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null },
		...projectFields(data, fields)
	};
}
import type { PageResult } from './hubHomeClient.types';
/** The owner projection uses a successful response with a neutral body when unavailable. */
export async function readHome(api: BrowserApi, page?: string): Promise<PageResult> {
	try {
		if (!page) return await api.get<ReadHomeResult>('/api/hub-home');
		const result = await api.get<PageResult>('/api/hub-home', { page });
		if (!result.granted || !result.actorId || result.page !== page || !Array.isArray(result.fields))
			return { granted: false, snapshot: null };
		return {
			...result,
			snapshot: result.snapshot ? selectSnapshot(result.snapshot, result.fields) : null
		};
	} catch (error) {
		// A busy or unavailable server gives no new access decision for an open viewer.
		const status = error instanceof Error && 'status' in error ? error.status : undefined;
		const transient =
			status === 0 ||
			(page === 'browsers' &&
				(status === 429 || (typeof status === 'number' && status >= 500 && status < 600)));
		return { granted: false, snapshot: null, ...(transient && { transient: true as const }) };
	}
}

export function homeSnapshot(result: ReadHomeResult | null): OwnerHomeSnapshot | null {
	return result?.granted ? result.snapshot : null;
}

/** Reads and approves drafts with the Hub browser session. */
export function homeOutgoing(api: BrowserApi): HomeOutgoingSource {
	return {
		read: () => api.get(homeOutgoingPath),
		write: (action) => api.send('POST', homeOutgoingPath, action)
	};
}

const operations = pageOperations(registry.operations);
export function pageTransport(page: string, send: typeof fetch = fetch) {
	return (async (input: string | URL | Request, init?: RequestInit) => {
		if (typeof input !== 'string') throw Error('Page requests must name a registered resource');
		const params = operations.encode(page, init?.method ?? 'GET', input);
		return send('/api/hub-home?' + params, {
			...init,
			credentials: 'same-origin',
			redirect: 'error',
			cache: 'no-store'
		});
	}) as typeof fetch;
}
export function pageApi(page: string) {
	return browserApi(pageTransport(page));
}
