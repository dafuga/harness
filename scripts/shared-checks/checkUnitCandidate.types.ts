export interface CandidateCrop {
	id: string;
	kind: 'page' | 'component';
	part: string;
	state: string;
	viewport: 'phone' | 'tablet' | 'desktop';
}

export interface CandidateRenderJob {
	kind: 'candidate';
	id: string;
	part: string;
	modules: Array<[string, string]>;
	crops: CandidateCrop[];
}

export interface CandidateRenderShot {
	cropId: string;
	state: string;
	viewport: 'phone' | 'tablet' | 'desktop';
	width: number;
	height: number;
	bytes: string;
	domTexts?: Array<{ text: string; x: number; y: number; width: number; height: number }>;
}

export interface CandidateRenderResult {
	id: string;
	shots?: CandidateRenderShot[];
	error?: string;
	elapsedMs: number;
}

export interface CandidateQueue {
	pending: CandidateRenderJob[];
	waiting: Map<string, (result: CandidateRenderResult) => void>;
}
