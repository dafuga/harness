// @harness-uid u_kw7hf3onif
import type { ContractRow } from './buildPartRows.types';
import type { BuildCause, TaskBuildStage, WorkerOutcome } from './buildTask.types';

export type BuildWay = 'script-wire' | 'wire' | 'write';

/** A rung of a part's ladder, named for the round it is: whichever coder writes it (#1443). */
export type BuildLadderStep =
	| 'script-wire'
	| 'wire-1'
	| 'wire-2'
	| 'write-1'
	| 'write-2'
	| 'write-3';

/** The same rungs as receipts named them before #1443, when only Haiku wrote a round. */
export type LegacyLadderStep = `haiku-${Exclude<BuildLadderStep, 'script-wire'>}`;

/** A step as a receipt holds it: by its name of now, or of before in a row kept from then. */
export type StoredLadderStep = BuildLadderStep | LegacyLadderStep;

export interface ReadyModuleInput {
	name: string;
	type: string;
	required?: boolean;
}

/** Matches Phase 3 `auditWireOnly` ReadyModule contract (`2qw7q8` a095b7891a). */
export interface ReadyModule {
	id: string;
	name: string;
	source: string;
	import: string;
	kit: boolean;
	purpose: string;
	inputs: ReadyModuleInput[];
	states: string[];
	preview: string;
	facts: string[];
	atom?: boolean;
}

export interface WireAuditFinding {
	rule: string;
	message: string;
}

export interface LadderStepCall {
	way: BuildWay;
	step: BuildLadderStep;
	model: string;
	intelligence: 'max';
	brief?: string;
	source?: string;
	refusal?: string;
}

export interface LadderStepOutcome extends WorkerOutcome {
	source?: string;
	queuedMinutes?: number;
	/** A failure the build names itself (auth, a lost child); the ladder reads the rest from the error. */
	cause?: BuildCause;
}

export interface LadderTesterResult {
	passed: boolean;
	detail: string;
	/** Who judged, when not the part tester. */
	actor?: string;
	/** The failure's cause, when the judge knows it better than the rung's place on the ladder. */
	cause?: BuildCause;
	/** The build stops the part here; no later step runs. */
	stop?: boolean;
}

export interface LadderPorts {
	computer: string;
	shortlist: ReadyModule[];
	rows: ContractRow[];
	crop?: string;
	scriptWire?(shortlist: ReadyModule[], rows: ContractRow[]): string | undefined;
	auditWireOnly?(input: {
		target: string;
		source: string;
		catalog: ReadyModule[];
	}): WireAuditFinding[];
	runStep(call: LadderStepCall): Promise<LadderStepOutcome>;
	runTester(step: BuildLadderStep): Promise<LadderTesterResult>;
	/** After a step's worker failed: the build keeps what it learned and may stop the part. */
	failed?(
		step: BuildLadderStep,
		outcome: LadderStepOutcome,
		isLast: boolean
	): Promise<'stop' | void>;
	reserve(): Promise<boolean>;
	release(): void;
	record(row: TaskBuildStage): Promise<void>;
	now?(): number;
}

/** One rung of a part's ladder: the way it builds, the step it records and what it costs. */
export interface StepSpec {
	way: BuildWay;
	step: BuildLadderStep;
	model: string;
	audit: boolean;
	paid: boolean;
}

export interface StepContext {
	scripted?: string;
	lastRefusal?: string;
	isLast: boolean;
}

export interface RowEntry {
	stage: 'code' | 'tester';
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	costUsd: number;
	turns?: number;
	cause?: BuildCause;
	minutes?: number;
	queuedMinutes?: number;
}

/** What one part's ladder remembers between its steps. */
export interface LadderState {
	last?: LadderStepOutcome;
	/** The build ended this part's ladder: a lost child, a broken user, a login. */
	halted: boolean;
}
