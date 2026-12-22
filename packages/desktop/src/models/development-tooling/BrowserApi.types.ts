// @harness-uid u_ic3av7l4nf
import type { AttestedMedia } from '../verification-evidence/DesktopEvidence.types';

export type Query = Record<string, string | null | undefined>;

export interface BrowserApi {
	scopedChat?<T>(mode: 'scoped' | 'receipt', body: unknown): Promise<T>;
	/** The client's own transport, for a Hub read built elsewhere: a refusal is thrown as `get` does. */
	transport?(address: string, init: RequestInit): Promise<Response>;
	media(path: string, query?: Query): Promise<AttestedMedia>;
	get<T>(path: string, query?: Query): Promise<T>;
	send<T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T>;
	bytes(path: string, query?: Query): Promise<Uint8Array>;
}

export interface ApiFailure extends Error {
	status: number;
	code: string;
}
