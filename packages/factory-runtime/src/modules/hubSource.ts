// @harness-uid u_rsgqb3ivkk
import type { HubSourceOptions } from './hubSource.types';

/** read-source adapter: GET one same-origin Hub endpoint without following redirects. */
export function hubSource(path: string, options: HubSourceOptions) {
	return async (): Promise<unknown> => {
		if (!path.startsWith('/api/')) throw new Error('Hub path must start with /api/');
		const send = options.send ?? globalThis.fetch;
		const response = await send(path, {
			method: 'GET',
			credentials: 'same-origin',
			redirect: 'error'
		});
		if (!response.ok) throw options.unavailable(response.status);
		return response.json();
	};
}
