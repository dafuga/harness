// @harness-uid u_4473u3bx3r
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { ReadHubRequest, ReadHubResult, ReadHubSettings } from './readHub.types';

const schema = z.strictObject({ cache: z.enum(['default', 'no-store']) });
// One leading slash: '//host' and '/\host' would leave the Hub.
const sameOrigin = /^\/(?![/\\])/;

/**
 * GET one Hub address on the same origin, never following a redirect. A refusal keeps its status
 * and reply; a failed send or a body that is not JSON is thrown unchanged. No retry.
 */
export function readHub(settings: ReadHubSettings) {
	const { cache } = moduleSettings('read-hub', schema, settings);
	return async (address: string, { send, signal }: ReadHubRequest): Promise<ReadHubResult> => {
		if (!sameOrigin.test(address)) throw new Error('Not a Hub address');
		const response = await send(address, {
			method: 'GET',
			credentials: 'same-origin',
			redirect: 'error',
			...(cache === 'no-store' ? { cache } : {}),
			...(signal ? { signal } : {})
		});
		return response.ok
			? { ok: true, data: await response.json() }
			: { ok: false, status: response.status, response };
	};
}
