import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryBuildModelCall,
	FactoryBuildModelCaller,
	FactoryBuiltStepResult,
	FactoryIssueOpener
} from './factoryBuild.types';
import type { FactoryPlannedPart } from './factoryPlan.types';

export interface FactoryBuildStatusStore {
	schemaVersion: 1;
	factoriesBuilt: string[];
}

export interface FactoryStepBuildContext {
	root: string;
	outDir: string;
	factoryName: string;
	budgetUsd: number;
	paid: boolean;
	resume?: boolean;
	modelLadder: FactoryAiLadderRung[];
	caller: FactoryBuildModelCaller;
	issueOpener: FactoryIssueOpener;
	part: FactoryPlannedPart;
	wave: number;
	/** Concrete outputs produced by upstream steps in earlier waves. */
	upstreamOutputs?: Record<string, unknown>;
	/** Step's declared outsideActions from factory.json. */
	outsideActions?: string[];
}

export interface FactoryStepBuildOutcome {
	step: FactoryBuiltStepResult;
	modelCalls: FactoryBuildModelCall[];
	sampleOutputs?: Record<string, unknown>;
}

/** Everything a part build needs except the part and its wave. */
export type FactoryWaveBase = Omit<FactoryStepBuildContext, 'part' | 'wave'>;

/** A part module's `execute<Name>` export as the judge calls it. */
export type FactoryStepFn = (input: Record<string, unknown>, deps?: unknown) => Promise<unknown>;

/** What one judged call returned or threw. */
export interface FactoryRowOutcome {
	value?: unknown;
	error?: { message: string; code?: unknown };
}

/** A failure row's scripted model answer: the reply deps.model returns, or the error code it throws. */
export interface FactoryModelScript {
	reply?: unknown;
	error?: string;
}

export interface FactoryScriptedDeps {
	toolsCalled: string[];
	toolInputs: Record<string, Record<string, unknown>>;
	modelCalls: number;
	/** What deps.model returned, in call order, so the build can keep the reply in samples.json. */
	modelReplies: unknown[];
	actionsCalled: { action: string; request: Record<string, unknown> }[];
}
