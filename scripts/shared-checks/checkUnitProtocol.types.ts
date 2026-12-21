export interface Shot {
	id: string;
	part: string;
	kind: 'page' | 'component';
	route: string;
	viewport: 'phone' | 'desktop';
	state: string;
}
export interface UnitJob {
	id: string;
	shot?: Shot;
	factory?: string;
	module?: string;
	files: string[];
}
export interface Receipt {
	host?: string;
	id: string;
	elapsedMs: number;
	error?: string;
}
