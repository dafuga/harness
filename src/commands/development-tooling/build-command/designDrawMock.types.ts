// @harness-uid u_kw7hf3onif
import type { DesignTrackerCall } from './designReviewPost.types';

export interface MockDesignItem {
	id: string;
	title: string;
	project: string;
	planning?: { artifacts: Record<string, unknown> };
}

export interface MockDesignTracker {
	call: DesignTrackerCall;
	calls: string[][];
}
