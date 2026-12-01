import type { Server } from 'node:http';
import type { Page } from 'playwright';
import type { ViteDevServer } from 'vite';
import type { BrowserAction, BrowserCheck, BrowserRowSpec } from './browserRowTypes';
import type { FailureStage, LockedEvidence, RowShadowResult, ShadowVerdict } from './shadowTypes';

export type OwnedSourcesLookup = (unitId: string) => string[] | undefined;

export interface ComponentFault {
	verdict: ShadowVerdict;
	reason: string;
}

export interface RowIds {
	unitId: string;
	caseId: string;
	screenshotPath?: string;
}

export interface RowCtx extends RowIds {
	errors: Error[];
	initialHistory: number;
	timing: SettleTiming;
	evidence?: LockedEvidence;
}

export type ActionOf<K extends BrowserAction['kind']> = Extract<BrowserAction, { kind: K }>;

export interface BrowserRowHost {
	runRow(
		unitId: string,
		caseId: string,
		spec: BrowserRowSpec,
		evidence?: LockedEvidence
	): Promise<RowShadowResult>;
	close(): Promise<void>;
}

export interface BrowserRowHostOptions {
	/** Deadline for loading the case page and mounting the component (includes the first compile). */
	mountTimeoutMs?: number;
	/** How long every check must keep holding after it first matched. */
	settleMs?: number;
	/** Owned source lookup; defaults to the unit spec under specification/units. */
	ownedSources?: OwnedSourcesLookup;
}

export interface Run {
	page: Page;
	url: string;
	component: string;
	spec: BrowserRowSpec;
	stepMs: number;
	mountMs: number;
	progress: { stage: FailureStage };
}

export interface HostState {
	root: string;
	screenshotsDir?: string;
	timeoutMs: number;
	mountMs: number;
	timing: { waitMs: number; settleMs: number };
	owned: OwnedSourcesLookup;
	ensureServer(pkgDir: string): Promise<ServerEntry>;
	newPage(): Promise<Page>;
	closePage(page: Page): Promise<void>;
}

export interface RowInput {
	unitId: string;
	caseId: string;
	spec: BrowserRowSpec;
	evidence?: LockedEvidence;
}

export interface SettleTiming {
	/** How long one check may take to reach its expected value. */
	waitMs: number;
	/** How long every check must keep holding after all of them first matched. */
	settleMs: number;
	pollMs?: number;
}

export type ChecksOutcome =
	| { status: 'pass'; observed: unknown[] }
	| { status: 'fail' | 'invalid' | 'defect'; error: string };

export interface Sampler {
	page: Page;
	initialHistory: number;
	timing: SettleTiming;
}

export type AriaRole = Parameters<Page['getByRole']>[0];

/** pass/fail are module outcomes; invalid = cannot be expressed; defect = the row itself is wrong. */
export type BrowserCheckResult =
	| { status: 'pass'; observed: unknown }
	| { status: 'fail'; error: string; observed?: unknown }
	| { status: 'invalid'; error: string }
	| { status: 'defect'; error: string };

export type CheckOf<K extends BrowserCheck['kind']> = Extract<BrowserCheck, { kind: K }>;

export type Single<T> = { ok: true; value: T } | { ok: false; result: BrowserCheckResult };

/** Where one row is mounted from; `faults` are stand-in import faults recorded by that server. */
export interface RowServer {
	url: string;
	faults: string[];
	release(): Promise<void>;
}

export interface ServerEntry {
	http: Server;
	vite: ViteDevServer;
	url: string;
}
