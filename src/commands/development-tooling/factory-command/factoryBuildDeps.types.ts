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
