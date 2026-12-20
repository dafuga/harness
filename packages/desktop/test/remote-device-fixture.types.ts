/** What the fixture Mac answers for Home besides its whole view. */
export interface HomeHandlers {
	personalTasks?: (input: unknown) => Promise<unknown>;
	homeChat?: (input: unknown) => Promise<unknown>;
	homeReads?: Record<string, (input: unknown) => Promise<unknown>>;
}
