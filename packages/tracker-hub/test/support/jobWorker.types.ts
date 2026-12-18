import type { Request as LocalRequest, Response as LocalResponse } from 'miniflare';
export interface Delivery {
	config: string;
	handler(request: LocalRequest): Promise<LocalResponse>;
}
