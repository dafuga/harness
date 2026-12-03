export interface SenderOptions {
	database: string;
	fetch: unknown;
	now: () => number;
	asks: () => unknown[];
	safety: { read: () => unknown; complete: (generation: string) => unknown };
}
