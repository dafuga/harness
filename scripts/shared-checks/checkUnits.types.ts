export interface HubUnit {
	id: string;
	name: string;
	kind: 'page' | 'component' | 'factory';
	paths: string[];
	pages: string[];
}
