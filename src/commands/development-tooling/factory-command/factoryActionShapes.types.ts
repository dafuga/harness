// @harness-uid u_kw7hf3onif
/** What a live outside-action adapter reads from a request and returns (`?` marks an optional field). */
export interface FactoryActionShape {
	takes: string[];
	returns: string[];
}

/** One recorded outside call: `family:action` and the request the step sent. */
export interface FactoryActionCall {
	action: string;
	request: Record<string, unknown>;
}
