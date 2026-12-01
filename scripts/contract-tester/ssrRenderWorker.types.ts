import type { CheckedErrorShape } from './lockedEvidence.types';
import type { SsrStandIns, StandInFault } from './standIns.types';

export interface SsrWorkerRequest {
	id: number;
	op: 'load' | 'render';
	pkgDir: string;
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
	/** Validated stand-ins of the row; `file` values are absolute paths. */
	standIns?: SsrStandIns;
}

export type SsrWorkerResponse =
	| { id: number; ok: true; body?: string; head?: string }
	| { id: number; ok: false; error: CheckedErrorShape }
	/** The row's stand-in data could not be applied; nothing was judged. */
	| { id: number; ok: false; setup: StandInFault };
