export interface PreparedTarget {
	invoke: (...args: unknown[]) => unknown;
	receiver?: unknown;
}
