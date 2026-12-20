// @harness-uid u_kw7hf3onif
import type { DiscoveredEndpoint } from './uiWiringEndpoints.types';

export type DiscoveredStep = {
	id: string;
	inputs: string[];
	outputs: string[];
	built?: boolean;
};

export type DiscoveredFactory = {
	name: string;
	source: 'design' | 'built' | 'registry';
	steps: DiscoveredStep[];
};

export type DiscoveryCatalog = {
	factories: DiscoveredFactory[];
	endpoints: DiscoveredEndpoint[];
};
