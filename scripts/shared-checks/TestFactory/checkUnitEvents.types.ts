import type { Receipt } from '../checkUnitProtocol.types';

/** What one run hears from its workers. Base runs and the peer's own process have none. */
export type SweepContext = {
	/** `final` is false while the group of a finished file is still running. */
	save: (rows: readonly Receipt[], final: boolean) => void;
	groups: { done: number; total: number };
	files: { done: number; total: number };
	/** Asked-for Vitest workers; free memory and cores still bound them. */
	workers?: number;
	/** The peer's own run prints nothing: the coordinator reports its groups. */
	quiet?: boolean;
};
