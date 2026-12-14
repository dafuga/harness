export interface FeedbackInput {
	screenshot: string;
	note: string;
	path: string;
}

export interface FeedbackAttachmentSummary {
	id: string;
	kind: 'doc';
	title: string;
	bytes: number;
}

export interface FeedbackTrackerItem {
	id: string;
	kind: 'feedback';
	routeTo: 'cos';
	agentId: 'cos';
	agent: 'Chief of Staff';
	title: string;
	note: string;
	path: string;
	attachment: FeedbackAttachmentSummary;
	submittedBy: string;
	createdAt: string;
}
