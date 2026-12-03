// @harness-uid u_e2vhrbn3wo
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { OwnedSourcesLookup } from './browserRowLane.types';
import type { CheckedErrorShape } from './lockedEvidence.types';

export interface SsrRenderRequest {
	pkgDir: string;
	/** Component path relative to the package, starting with "/". */
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
}

export type SsrOutcome =
	| { kind: 'ok'; body: string; head: string }
	| { kind: 'threw'; error: CheckedErrorShape }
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
