// @harness-uid u_kw7hf3onif
import type { FactoryModelScript } from './factoryBuild.types';
export interface FactoryScriptedDepsOptions {
	fields: string[];
	wording?: string;
	failModel?: boolean;
	/** Outside-action families the part may use (`git`, `fs`, `tracker`, `render`). */
	families?: string[];
	model?: FactoryModelScript;
	/** Scripted replies or errors keyed `family:action`. */
	actions?: Record<string, FactoryModelScript>;
}

/** One AI-replay row's inputs with the sample's `$model` and `$actions` scripts split off. */
export interface FactoryReplayInput {
	input: Record<string, unknown>;
	wording: string;
	model?: FactoryModelScript;
	actions?: Record<string, FactoryModelScript>;
}
