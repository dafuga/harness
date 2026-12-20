export type Row = Record<string, unknown>;

export interface Receipt {
	count: number;
	columns: Record<string, string>;
}

export interface Report {
	rows: number;
	columns: Record<string, number>;
}
