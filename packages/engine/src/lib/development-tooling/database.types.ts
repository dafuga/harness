export interface RecordDatabase {
	readonly engine: string;
	read<T>(id: string): { revision: number; payload: T } | null;
	create(id: string, payload: object): void;
	replace(id: string, expectedRevision: number, payload: object): boolean;
	close(): void;
}
