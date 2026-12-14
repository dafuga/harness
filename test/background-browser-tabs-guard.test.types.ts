/** One DevTools command a fake browser socket received. */
export interface RecordedCommand {
	method: string;
	params: Record<string, unknown>;
	sessionId?: string;
}
