// @harness-uid u_kw7hf3onif
export type CandidateFeedback =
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
