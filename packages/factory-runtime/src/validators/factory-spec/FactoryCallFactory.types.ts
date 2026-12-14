// @harness-uid u_j6yk4auwza
export type FactoryCallFactoryMode = 'mock' | 'live';

/** Configuration for a typed call-factory step ("one factory using another", Milestone 2). */
export interface FactoryCallFactoryConfig {
	factory: string;
	flow?: string;
	modes?: FactoryCallFactoryMode[];
	budgetUsd?: number;
	timeoutMs?: number;
	inputMap?: Record<string, string>;
}
