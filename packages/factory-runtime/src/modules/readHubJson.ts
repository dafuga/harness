// @harness-uid u_wfdp7bgzyh
import type { ReadHubJsonOptions } from './readHubJson.types';

/** GET one same-origin Hub endpoint without following redirects, then check the reply shape. */
export async function readHubJson<T>(path: string, options: ReadHubJsonOptions<T>): Promise<T> {
	if (!path.startsWith('/api/')) throw new Error('Hub path must start with /api/');
	const send = options.send ?? globalThis.fetch;
	const response = await send(path, {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!response.ok) throw options.unavailable(response.status);
	return options.parse(await response.json());
}
