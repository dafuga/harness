// @harness-uid u_snzypx24d6
import type {
	FactoryAiEffort,
	FactoryAiLadderRung
} from '../../validators/factory-spec/FactorySpec.types';

export interface MockLadderRungOutcome {
	data?: unknown;
	error?: string;
	errorCode?: string;
	costUsd?: number;
}

export type MockLadderScript =
	| ReadonlyArray<MockLadderRungOutcome>
	| Readonly<Record<string, MockLadderRungOutcome>>;

export interface MockLadderCallRecord {
	rungIndex: number;
	model: string;
	effort: FactoryAiEffort;
	prompt: string;
	mock: true;
	costUsd: number;
}

export interface MockLadderCallerResult {
	model: string;
	effort: FactoryAiEffort;
	costUsd: number;
	data: unknown;
	mock: true;
}

export interface MockLadderHarness {
	calls: MockLadderCallRecord[];
	paidCalls(): number;
	call(request: {
		rung: FactoryAiLadderRung;
		rungIndex: number;
		prompt: string;
	}): Promise<MockLadderCallerResult>;
}
