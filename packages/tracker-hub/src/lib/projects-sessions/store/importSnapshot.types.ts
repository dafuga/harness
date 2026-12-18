export type Row = Record<string, string | number | null>;
export interface Batch {
	table: string;
	offset: number;
	source: string;
	rows: Row[];
	columns?: string[];
}
