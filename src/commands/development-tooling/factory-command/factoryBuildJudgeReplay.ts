import type {
	FactoryAiReplayTranscript,
	FactoryFailureSort,
	FactoryJudgeRowVerdict
} from './factoryBuild.types';
import type { FactoryJudgeLane, FactoryJudgeRow } from './factoryPlan.types';

function verdict(row: FactoryJudgeRow, passed: boolean, reason: string): FactoryJudgeRowVerdict {
	return { rowId: row.id, lane: row.lane, passed, reason };
}

function toolProblem(row: FactoryJudgeRow, transcript: FactoryAiReplayTranscript) {
	const expected = row.expectedTools ?? [];
	for (const tool of expected) {
		if (!transcript.toolsCalled.includes(tool)) return `Missing expected tool call: ${tool}`;
		const input = transcript.toolInputs[tool];
		if (!input || typeof input !== 'object')
			return `Missing structured input object for tool: ${tool}`;
	}
	const unexpected = transcript.toolsCalled.find((tool) => !expected.includes(tool));
	if (expected.length > 0 && unexpected) return `Unexpected tool call: ${unexpected}`;
	return undefined;
}

/** Judge an AI-powered step per #1255: check tools called, inputs, and output shape — never wording. */
export function judgeAiStepReplay(
	row: FactoryJudgeRow,
	transcript: FactoryAiReplayTranscript
): FactoryJudgeRowVerdict {
	const problem = toolProblem(row, transcript);
	if (problem) return verdict(row, false, problem);
	const missing = (row.expectedOutputFields ?? []).find((field) => !(field in transcript.output));
	if (missing) return verdict(row, false, `Missing expected output field: ${missing}`);
	const tools = transcript.toolsCalled.join(', ');
	return verdict(
		row,
		true,
		`Verified tools [${tools}] and output shape for ${transcript.scenario}.`
	);
}

/** Sort a twice-failed non-contradictory step into #899 Spent 2–8 buckets (skipping picture steps). */
export function sortFactoryBuildFailure(lane: FactoryJudgeLane): FactoryFailureSort {
	const mapping: Record<
		FactoryJudgeLane,
		{ spentStep: FactoryFailureSort['spentStep']; bucket: string }
	> = {
		call: { spentStep: 'Spent 3', bucket: 'contract-call-mismatch' },
		cli: { spentStep: 'Spent 4', bucket: 'cli-surface-mismatch' },
		transition: { spentStep: 'Spent 5', bucket: 'state-transition-mismatch' },
		'flow-replay': { spentStep: 'Spent 6', bucket: 'flow-replay-mismatch' },
		failure: { spentStep: 'Spent 7', bucket: 'failure-policy-mismatch' },
		'ai-replay': { spentStep: 'Spent 8', bucket: 'ai-tool-or-shape-mismatch' }
	};
	return {
		...mapping[lane],
		skippedPictureSteps: true,
		handFixed: false
	};
}
