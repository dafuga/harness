export type FeedbackCategory = 'bug' | 'design' | 'idea';

export interface FeedbackSubmission {
	note: string;
	category: FeedbackCategory;
	route: string;
	viewportWidth: number;
	theme: 'dark' | 'light';
	revision?: string;
}
