// @harness-uid u_kw7hf3onif
import type { DesignTrackerCall } from './designReviewPost.types';

export interface MockDesignItem {
	id: string;
	title: string;
	project: string;
	question?: string;
	needs_daniel?: boolean;
	resolved?: boolean;
	answer?: string;
	answered_by?: string;
	attachments?: { kind: string; url: string }[];
	planning?: { artifacts: Record<string, unknown> };
}

export interface MockDesignTracker {
	call: DesignTrackerCall;
	calls: string[][];
}
