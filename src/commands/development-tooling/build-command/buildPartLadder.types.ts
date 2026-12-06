// @harness-uid u_kw7hf3onif
import type { ContractRow } from './buildPartRows.types';
import type { TaskBuildStage, WorkerOutcome } from './buildTask.types';

export type BuildWay = 'script-wire' | 'wire' | 'write';

export type BuildLadderStep =
	| 'script-wire'
	| 'haiku-wire-1'
	| 'haiku-wire-2'
	| 'haiku-write-1'
	| 'haiku-write-2'
	| 'haiku-write-3'
	| 'sonnet-write-1';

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
}

export interface LadderTesterResult {
	passed: boolean;
	detail: string;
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
	reserve(): Promise<boolean>;
	release(): void;
	record(row: TaskBuildStage): Promise<void>;
	now?(): number;
}
