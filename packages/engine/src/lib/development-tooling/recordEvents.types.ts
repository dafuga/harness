import type { z } from 'zod';
import type { model, change } from './recordSchema';
export type DatabasePlan = z.infer<typeof model>;
export type DatabaseEvent = {
	id: string;
	record: string;
	collection: string;
	field: string;
	event: z.infer<typeof change>;
	factory: string;
	before?: unknown;
	after?: unknown;
};
export type DatabaseFactories = Record<string, (event: DatabaseEvent) => void | Promise<void>>;
export type Statement = { sql: string; values?: string[] };
export type RecordDriver = {
	engine: 'd1' | 'sqlite' | 'postgresql';
	query: (sql: string, values: string[]) => Promise<Record<string, unknown>[]>;
	// Apply schema changes all together, including removal of superseded triggers.
	migrate: (statements: Statement[]) => Promise<void>;
};
export interface D1Statement {
	bind(...values: string[]): D1Statement;
	all(): Promise<{ results: Record<string, unknown>[] }>;
}
export interface D1Binding {
	prepare(sql: string): D1Statement;
	batch(statements: D1Statement[]): Promise<unknown>;
}
export type VerifiedAccount = { actor: string; owner: string; roles?: readonly string[] };
export type RecordEndpoint = (
	request: Request,
	identity: VerifiedAccount
) => Promise<Response | null>;
