import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import type { ReadHubRequest } from '@dafuga01/factory-runtime/modules/readHub.types';
import type { LiveProjectPartsSnapshot } from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import { explorerParts, type ProjectCatalogData } from './ProjectsFactory';

const read = readHub({ cache: 'no-store' });

/** Project live catalog snapshot into parts, summary metrics, modules, and code items. */
export function explorerCatalog(snapshot: LiveProjectPartsSnapshot): ProjectCatalogData {
	return {
		parts: explorerParts(snapshot),
		summary: snapshot.summary,
		modules: snapshot.modules,
		code: snapshot.code
	};
}

/** The project and part list. `send` is the Hub API client's transport, which keeps sign-in. */
export async function readProjectParts(send: ReadHubRequest['send']) {
	const reply = await read('/api/explore', { send });
	if (!reply.ok) throw new Error(`Project list unavailable (${reply.status})`);
	return explorerCatalog(reply.data as LiveProjectPartsSnapshot);
}
