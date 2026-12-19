// @harness-uid u_gvqtr5mdwv
export class TrackerNodeTransportError extends Error {
	/** `status` is the HTTP status of a failed response, when one arrived. */
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
	}
}

/** Keep upstream bodies and exception messages out of the service log. */
export function renewalFailure(error: unknown) {
	if (error instanceof TrackerNodeTransportError) {
		const status = Number(error.status);
		return {
			reason: status ? `HTTP ${status}` : 'transport',
			retry: status >= 500 && status < 600
		};
	}
	if (error instanceof Error) {
		if (error.name === 'TimeoutError') return { reason: 'timeout', retry: true };
		if (error.name === 'AbortError') return { reason: 'aborted', retry: false };
		const code = 'code' in error && typeof error.code === 'string' ? error.code : '';
		if (
			['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ConnectionClosed', 'ConnectionRefused'].includes(code)
		)
			return { reason: code, retry: true };
	}
	return { reason: 'request or validation', retry: false };
}
