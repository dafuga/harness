import type { readUiTargetApis } from './factoryRunUiTargetApis';

export type TargetApi = ReturnType<typeof readUiTargetApis>[number];
export type MethodPath = { method: string; path: string };
export type WiringBinding = { component: string; kind?: string; prop?: string; apiRequest?: string };
export type TargetRow = { part: string; path: string; componentName: string };
export type TargetSectionContext = {
	planName?: string;
	bindings: WiringBinding[];
	pinnedEndpoints: MethodPath[];
	commit: string;
};
