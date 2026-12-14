import { hubBody } from '../hub-http/hubHttp';

/** Reads and validates a bounded UTF-8 JSON object body (throws invalid-input on rejection). */
export function hubRouteBody(request: Request): Promise<Record<string, unknown>> {
	return hubBody(request);
}
