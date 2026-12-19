// @harness-uid u_7pdzn43rsi
import type { z } from 'zod';
import type { suiteSchema } from './caseSchema';
import type { ClockLogEntry } from './fakeClock';
import type { FakeCallLogEntry } from './fakeProvider';

export type Suite = z.infer<typeof suiteSchema>;
export type ModuleCases = Suite['modules'][number];
export type TestCase = ModuleCases['cases'][number];
export type CallCase = Extract<TestCase, { kind: 'call' }>;
export type CliCase = Extract<TestCase, { kind: 'cli' }>;
export type TransitionCase = Extract<TestCase, { kind: 'transition' }>;
export type FlowReplayCase = Extract<TestCase, { kind: 'flow-replay' }>;
export type FailureCase = Extract<TestCase, { kind: 'failure' }>;
export type Argument = NonNullable<CallCase['construct']>[number];
export type Interaction = CallCase['fakes'][number];

export type BoundCall = Omit<CallCase, 'input'> & { args: Argument[] };
export type BoundFailure = Omit<FailureCase, 'input'> & { args: Argument[] };
export type NodeCase = (BoundCall | CliCase | TransitionCase | FlowReplayCase | BoundFailure) & {
	providers: Provider[];
};
export type BoundCase = NodeCase;

export interface Provider {
	id: string;
	members: Record<string, { operation: string; async: boolean }>;
}

export interface BoundModule {
	unit: string;
	cases: BoundCase[];
}

export interface CaseResult {
	id: string;
	kind: TestCase['kind'];
	status: 'pass' | 'fail' | 'invalid' | 'timeout';
	detail?: string;
	callLog?: readonly FakeCallLogEntry[];
	clockLog?: readonly ClockLogEntry[];
	ms: number;
}
