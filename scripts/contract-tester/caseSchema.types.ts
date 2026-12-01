// @harness-uid u_7pdzn43rsi
import type { z } from 'zod';
import type { suiteSchema } from './caseSchema';

export type Suite = z.infer<typeof suiteSchema>;
export type ModuleCases = Suite['modules'][number];
export type TestCase = ModuleCases['cases'][number];
export type BrowserCase = Extract<TestCase, { kind: 'browser' }>;
export type CallCase = Extract<TestCase, { kind: 'call' }>;
export type CliCase = Extract<TestCase, { kind: 'cli' }>;
export type Argument = NonNullable<CallCase['construct']>[number];
export type Interaction = CallCase['fakes'][number];

export type BoundCall = Omit<CallCase, 'input'> & { args: Argument[] };
export type BoundBrowser = Omit<BrowserCase, 'input'> & { props: Record<string, unknown> };
export type NodeCase = (BoundCall | CliCase) & { providers: Provider[] };
export type BoundCase = NodeCase | BoundBrowser;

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
	status: 'pass' | 'fail' | 'invalid' | 'skipped' | 'timeout';
	detail?: string;
	ms: number;
}
