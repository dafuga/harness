import type { LoadedWithBundle } from '../../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export interface PrototypePageDesign {
	route: string;
	appFactories: string[];
	serverFactories: string[];
	components: string[];
}

export interface PrototypeWiringRequest {
	root: string;
	target: string;
	pageName: string;
	inventory?: unknown[];
	source?: LoadedWithBundle;
	componentPath?: string;
	contractsPath?: string;
	designFactories?: { app: string[]; server?: string[] };
}
