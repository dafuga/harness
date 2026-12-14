// @harness-uid u_hbkhr2fveb
export interface SharedSources<T> {
	/** Null when this computer's Tracker could not be read. */
	read: () => Promise<T | null>;
	/** Makes the next read a new one, after this computer wrote to the Tracker. */
	expire: () => void;
}
