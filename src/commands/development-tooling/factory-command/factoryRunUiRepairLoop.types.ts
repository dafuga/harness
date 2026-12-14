export type UiVisualRepairTriggerStep = 'test-part-and-eye-review' | 'run-test-factory';

export interface UiVisualRepairRound {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	kind: 'visual-repair' | 'transport-retry';
	failingPart?: string;
	reason: string;
	resultError?: string;
	effort?: 'medium' | 'high';
	outcome: 'passed' | 'failed';
}

export interface UiVisualRepairBrief {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	failingPart?: string;
	failingParts?: string[];
	coordinatorFindings?: string;
	findings: string;
	priorFindings?: Array<{ round: number; findings: string }>;
	previousCode: string;
	effort: 'medium' | 'high';
	preferFallbackModel?: boolean;
}
