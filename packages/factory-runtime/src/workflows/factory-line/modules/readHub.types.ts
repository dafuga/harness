// @harness-uid u_tquvzptjns
export interface ReadHubSettings {
	/** 'no-store' for replies that must never come from the browser cache. */
	cache: 'default' | 'no-store';
}

export interface ReadHubRequest {
	/** fetch, or a host transport with the same shape. */
	send: (address: string, init: RequestInit) => Promise<Response>;
	signal?: AbortSignal;
}

export type ReadHubResult =
	| { ok: true; data: unknown }
	| { ok: false; status: number; response: Response };
