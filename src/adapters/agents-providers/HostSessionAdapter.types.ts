// @harness-uid u_42sqixteuj
import type { TaskRunInput } from '../../repositories/agents-providers/ModuleTaskRepository.types';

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
