import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import type { AppViewerFetcher } from './appViewerAdapter.types';

const read = readHub({ cache: 'no-store' });

/** A missing response means offline. A response that cannot be decoded still throws. */
export async function readAppViewer(url: string, fetcher: AppViewerFetcher = fetch) {
	let received = false;
	try {
		return await read(url, {
			send: async (address, init) => {
				const response = await fetcher(address, init);
				received = true;
				return response;
			}
		});
	} catch (error) {
		if (received) throw error;
		return undefined;
	}
}
