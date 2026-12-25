// @harness-uid u_ibdt5vhrup
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import type { RelayErrorCode } from '../../../../remote/src/index';

const replies = respond({ refusals: {} });

/** Every answer of the relay that has a body: JSON that is never cached and never sniffed. */
export function relayResponse(
	status: number,
	body: unknown,
	headers: Record<string, string> = {}
): Response {
	const response = replies.json(body, status);
	for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
	return response;
}

/** A failure is its code and nothing else. */
export function relayError(
	status: number,
	error: RelayErrorCode,
	headers: Record<string, string> = {}
): Response {
	return relayResponse(status, { error }, headers);
}
