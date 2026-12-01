import type { MARKERS } from './callRowValues';

export type MarkerKind = (typeof MARKERS)[number];

export interface ValueContext {
	fake(name: string): unknown;
	/** A prepared value by name, then a dotted property path into it. */
	ref(path: string): unknown;
}

export type Comparison = { equal: true } | { equal: false; unstatable: string | null };

/** The data of a `$response` marker: what a stand-in for `fetch` answers. */
export interface ResponseData {
	status?: number;
	headers?: Record<string, string>;
	/** A JSON body; sent with `content-type: application/json` unless `headers` names a type. */
	json?: unknown;
	text?: string;
}
