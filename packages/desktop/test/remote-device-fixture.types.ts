/** What the fixture Mac answers for Home besides its whole view. */
export interface HomeHandlers {
	homeChat?: (input: unknown) => Promise<unknown>;
	homeReads?: Record<string, (input: unknown) => Promise<unknown>>;
}
