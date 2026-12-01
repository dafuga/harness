// @harness-uid u_h2cj5iwl23
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

export type TaskInput = {
	module: string;
	verificationFiles: string[];
	instructions: string;
	wantedContract: ModuleTask['wantedContract'] & { check?: { argv: string[] } };
	check?: { argv: string[] };
};
export type Rule = { workspace: string; sources: string[]; generated?: string };
export type Loaded = { input: TaskInput; file: string };
