import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import type { ReadHubRequest } from '@dafuga01/factory-runtime/modules/readHub.types';
import { explorerParts } from './ProjectsFactory';

const read = readHub({ cache: 'no-store' });

/** The project and part list. `send` is the Hub API client's transport, which keeps sign-in. */
export async function readProjectParts(send: ReadHubRequest['send']) {
	const reply = await read('/api/explore', { send });
	if (!reply.ok) throw new Error(`Project list unavailable (${reply.status})`);
	return explorerParts(reply.data as Parameters<typeof explorerParts>[0]);
}
