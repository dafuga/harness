import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { OwnedSourcesLookup } from './browserRowLane.types';
import type { CheckedErrorShape } from './lockedEvidence.types';
import type { SsrStandIns, StandInFault } from './standIns.types';

export interface SsrRenderRequest {
	pkgDir: string;
	/** Component path relative to the package, starting with "/". */
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
	/** Validated `functions`, `builds` and `modules` of the row. */
	standIns?: SsrStandIns;
}

export type SsrOutcome =
	| { kind: 'ok'; body: string; head: string }
	| { kind: 'threw'; error: CheckedErrorShape }
	/** The row's stand-in data could not be applied in the worker. */
	| { kind: 'setup'; fault: StandInFault }
	| { kind: 'timeout'; phase: 'load' | 'render'; ms: number }
	| { kind: 'crashed'; reason: string };

export interface SsrHost {
	/** The repository root the rows' paths are resolved against. */
	root: string;
	/** Owned source lookup; the same rule the browser lane applies to the file a row renders. */
	owned: OwnedSourcesLookup;
	/** Loads the component; the deadline also covers the package's dev server start. */
	load(req: SsrRenderRequest, timeoutMs: number): Promise<SsrOutcome>;
	render(req: SsrRenderRequest, timeoutMs: number): Promise<SsrOutcome>;
	close(): Promise<void>;
}

export interface Pending {
	resolve: (outcome: SsrOutcome) => void;
	timer: ReturnType<typeof setTimeout>;
	proc: ChildProcessWithoutNullStreams;
}
