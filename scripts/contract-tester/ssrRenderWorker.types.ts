// @harness-uid u_hqbsstotb3
import type { CheckedErrorShape } from './lockedEvidence.types';

export interface SsrWorkerRequest {
	id: number;
	op: 'load' | 'render';
	pkgDir: string;
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
}

export type SsrWorkerResponse =
	| { id: number; ok: true; body?: string; head?: string }
	| { id: number; ok: false; error: CheckedErrorShape };
