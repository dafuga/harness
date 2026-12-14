export type FeedbackApiAssemblyStatus = 'ready' | 'client-ready-server-missing' | 'blocked';
export type FeedbackServerStatus = 'valid' | 'missing' | 'invalid';

export interface FeedbackServerValidation {
	status: FeedbackServerStatus;
	issues: string[];
}

export interface FeedbackApiAssembly {
	status: FeedbackApiAssemblyStatus;
	serverStatus: FeedbackServerStatus;
	files: string[];
	reason?: string;
	serverIssues?: string[];
}
