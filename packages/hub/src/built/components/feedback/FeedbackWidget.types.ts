export type FeedbackCategory = 'bug' | 'design' | 'idea';

export interface FeedbackSubmission {
	note: string;
	category: FeedbackCategory;
	route: string;
	viewportWidth: number;
	theme: 'dark' | 'light';
	revision?: string;
}

export interface FeedbackWidgetProps {
	open?: boolean;
	panelOpen?: boolean;
	sampleMode?: boolean;
	route?: string;
	viewportWidth?: number;
	theme?: 'dark' | 'light';
	revision?: string;
	statusMessage?: string;
	errorMessage?: string;
	onOpenChange?: (open: boolean) => void;
	onSubmit?: (payload: FeedbackSubmission) => void | Promise<void>;
}
