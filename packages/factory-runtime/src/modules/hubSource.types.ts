// @harness-uid u_jabhee6s3b
export interface HubSourceOptions {
	/** The caller's own error for a reply that is not ok. */
	unavailable: (status: number) => Error;
	send?: (path: string, init: RequestInit) => Promise<Response>;
}
