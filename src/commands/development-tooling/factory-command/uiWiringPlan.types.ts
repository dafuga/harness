import type { PlanRow } from './uiWiringPlanPorts';

export type HubSpec = {
	name: string;
	re: RegExp;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	apiRequest: string;
	inputs: readonly string[];
	isAction: (r: PlanRow, n: number) => boolean;
};
