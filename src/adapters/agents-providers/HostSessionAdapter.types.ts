// @harness-uid u_42sqixteuj
import type { z } from 'zod';
import type { TaskRunInput } from '../../repositories/agents-providers/ModuleTaskRepository.types';

export type HostStructuredRequest = {
	model: string;
	effort: string;
	prompt: string;
	schema: z.ZodType;
	images?: Buffer[];
	signal?: AbortSignal;
	limitMs?: number;
};

export type HostSessionRequest =
	| (Pick<
			TaskRunInput,
			'cwd' | 'provider' | 'model' | 'intelligence' | 'prompt' | 'images' | 'session'
	  > & {
			kind: 'task';
	  })
	| {
			kind: 'structured';
			cwd: string;
			model: string;
			intelligence: string;
			prompt: string;
			schema: Record<string, unknown>;
			images?: string[];
	  };
