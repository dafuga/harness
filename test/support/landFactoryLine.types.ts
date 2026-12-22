export type Row = Record<string, unknown>;
export type Call = (action: string, request: Row) => Promise<Row>;
export type Step = (input: Row, deps?: Record<string, Call>) => Promise<Row>;

/** What the outside of a landing answers. Anything left out answers as for a clean landing. */
export interface World {
	pull?: Row;
	now?: { head?: string; state?: string; base?: string; files?: unknown; parts?: unknown };
	units?: string[];
	rows?: Row[];
	baseline?: Row[];
	engine?: () => Row;
	merge?: () => Row;
	note?: () => Row;
	reach?: () => Row;
}
