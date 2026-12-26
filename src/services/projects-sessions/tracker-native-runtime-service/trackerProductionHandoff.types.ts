// @harness-uid u_bl6xl2h4a3
export interface ProductionHandoff {
	pr: string;
	sha: string;
	reviewer: string;
	reviewDue: string;
	operator: string;
	rolloutDue: string;
	cause: string;
	step: 'ack-review' | 'approve' | 'ack-rollout' | 'installed' | 'complete';
}
