// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { apiIssue } from './uiBuildRepair';

export type CandidateFeedback =
	| z.infer<typeof apiIssue>
	| { stage: 'navigation'; path: string; reason: string }
	| { stage: 'fields' | 'module'; reason: string };

export interface CandidateAttempt {
	candidateAttempt?: 1 | 2;
	modelCalls?: number;
	repairFeedback?: CandidateFeedback;
	repaired?: true;
}
export interface CandidateControl {
	refusal: (error: unknown) => CandidateFeedback | undefined;
	replace: (feedback: CandidateFeedback) => void;
}
