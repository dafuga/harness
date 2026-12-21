// @harness-uid u_w37iz2ws7e
export interface ReadHubJsonOptions<T> {
	/** Checks the reply and returns it; throw to refuse it. */
	parse: (body: unknown) => T;
	/** The caller's own error for a reply that is not ok. */
	unavailable: (status: number) => Error;
	send?: (path: string, init: RequestInit) => Promise<Response>;
}
