// @harness-uid u_ob4stlw5fp
import type { Query, ApiFailure, BrowserApi } from '../utils/browserApi';
import { BrowserApiRequestError } from './browserApi.types';
import { hostedResponse } from '$desktop/utils/networking-security/hostedResponse';
import { artifactLimit } from '$desktop/utils/reports-media/artifactMedia';
import { browserError } from '../utils/browserError';

/** A request that hangs must not hold the workspace: reads there are done one at a time. */
const patience = 30000;

function address(path: string, query: Query = {}): string {
	if (!path.startsWith('/api/'))
		throw new BrowserApiRequestError('Only the API of this site is called.');
	const set = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
	return set.length ? `${path}?${new URLSearchParams(set)}` : path;
}

async function failure(response: Response): Promise<ApiFailure> {
	const body: unknown = await response.json().catch(() => null);
	const stated = body && typeof body === 'object' && 'error' in body ? body.error : '';
	const code = typeof stated === 'string' ? stated : '';
	return Object.assign(new BrowserApiRequestError(browserError(code, response.status)), {
		status: response.status,
		code
	});
}

/**
 * The same-origin API as the signed-in browser reaches it. The session is a cookie the page
 * cannot read; nothing here adds a credential to a header or to an address. `failed` hears of
 * every coded refusal, so a page can notice that its session ended.
 */
export function browserApi(
	fetcher: typeof fetch = fetch,
	failed: (failure: ApiFailure) => void = () => {}
): BrowserApi {
	/** Every request of this client: time limit, one error for no answer, one for a refusal. */
	async function transport(url: string, init: RequestInit): Promise<Response> {
		const response = await fetcher(url, {
			...init,
			signal: AbortSignal.timeout(patience)
		}).catch(() => {
			throw Object.assign(new BrowserApiRequestError(browserError('', 0)), {
				status: 0,
				code: ''
			});
		});
		if (response.ok) return response;
		const refused = await failure(response);
		failed(refused);
		throw refused;
	}
	function call(method: string, url: string, body?: unknown, chat?: string): Promise<Response> {
		const write = method !== 'GET';
		return transport(url, {
			method,
			credentials: 'same-origin',
			cache: 'no-store',
			headers: write
				? {
						Accept: 'application/json',
						'Content-Type': 'application/json',
						...(chat && { 'x-hub-chat': chat })
					}
				: { Accept: 'application/json' },
			body: write ? JSON.stringify(body ?? {}) : undefined
		});
	}
	return {
		transport: (path, init) =>
			transport(address(path), { ...init, headers: { Accept: 'application/json' } }),
		scopedChat: async <T>(mode: 'scoped' | 'receipt', body: unknown) =>
			(await (await call('POST', address('/api/hub-home/chat'), body, mode)).json()) as T,
		get: async <T>(path: string, query?: Query) =>
			(await (await call('GET', address(path, query))).json()) as T,
		send: async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown) =>
			(await (await call(method, address(path), body)).json()) as T,
		media: async (path: string, query?: Query) => {
			const response = await call('GET', address(path, query));
			return {
				bytes: await hostedResponse(response, artifactLimit),
				mediaType: response.headers.get('content-type') ?? ''
			};
		},
		bytes: async (path: string, query?: Query) =>
			new Uint8Array(await (await call('GET', address(path, query))).arrayBuffer())
	};
}
