import type { FactoryAiLadderRung } from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryDataBag } from './FactoryLineRunner.types';
import type { FactoryActionRequest } from './FactoryPermissionGuard.types';

export type FactoryAiScenario = 'success' | 'refusedAction' | 'modelFailure';
export interface FactoryAiToolCall extends FactoryActionRequest {
	tool: string;
	input: unknown;
}
export interface FactoryAiLog {
	mode: 'MOCK';
	runId: string;
	branchKey: string;
	model: string;
	call?: FactoryAiToolCall;
}
export interface FactoryAiReplay {
	scenario: FactoryAiScenario;
	fixtures: Readonly<Record<string, unknown>>;
	prompts: Readonly<Record<string, string>>;
	log(event: FactoryAiLog): void;
}
export interface FactoryAiRequest {
	rung: FactoryAiLadderRung;
	prompt: string;
	inputs: FactoryDataBag;
	feedback?: string;
	signal: AbortSignal;
}
export interface FactoryAiReply {
	costUsd: number;
	tools?: FactoryAiToolCall[];
	output?: FactoryDataBag;
	error?: string;
}
export type FactoryAiEvent = { call: FactoryAiToolCall } | { reply: FactoryAiReply };
export interface FactoryAiModel {
	call(request: FactoryAiRequest): Promise<FactoryAiReply>;
	session(request: FactoryAiRequest): AsyncIterable<FactoryAiEvent>;
}
export interface FactoryAiExpectation {
	tools: readonly FactoryAiToolCall[];
	shape: Record<string, 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null'>;
}
