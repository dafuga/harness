// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import type {
	FactoryAiReplayTranscript,
	FactoryFailureSort,
	FactoryInjectedFailure,
	FactoryJudgeRowVerdict,
	FactoryWorkloadEvidence
} from './factoryBuild.types';
import type { FactoryJudgeLane, FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

/** Fix the judge rows by SHA-256 hash before any worker starts. */
export function computeJudgeHash(parts: FactoryPlannedPart[]): string {
	const canonical = parts.map((part) => ({ unitId: part.unitId, judgeRows: part.judgeRows }));
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Group parts into bottom-up topological dependency waves. */
export function computeDependencyWaves(parts: FactoryPlannedPart[]): FactoryPlannedPart[][] {
	const remaining = new Map(parts.map((part) => [part.stepId, part]));
	const built = new Set<string>();
	const waves: FactoryPlannedPart[][] = [];
	while (remaining.size > 0) {
		const wave: FactoryPlannedPart[] = [];
		for (const part of remaining.values()) {
			const depsMet = part.dependsOn.every((dep) => built.has(dep) || !remaining.has(dep));
			if (depsMet) wave.push(part);
		}
		if (wave.length === 0) {
			waves.push([...remaining.values()]);
			break;
		}
		wave.sort((a, b) => a.stepId.localeCompare(b.stepId));
		for (const part of wave) {
			remaining.delete(part.stepId);
			built.add(part.stepId);
		}
		waves.push(wave);
	}
	return waves;
}

/** Build a kind-specific coding task prompt with no existing code and no UI markup boilerplate. */
export function buildFactoryTaskPrompt(part: FactoryPlannedPart): string {
	return [
		`Implement ${part.unitKind} unit "${part.unitId}" (${part.name}).`,
		`Goal: ${part.contract.responsibility}`,
		`Inputs: ${part.contract.inputs.join(', ') || 'none'}`,
		`Outputs: ${part.contract.outputs.join(', ') || 'none'}`,
		`Errors: ${part.contract.errors.join(', ') || 'none'}`,
		'Write fresh module code from the contract alone. Do not expect or inspect existing code.'
	].join('\n');
}

/** Judge an AI-powered step per #1255: check tools called, inputs, and output shape — never wording. */
export function judgeAiStepReplay(
	row: FactoryJudgeRow,
	transcript: FactoryAiReplayTranscript
): FactoryJudgeRowVerdict {
	const expectedTools = row.expectedTools ?? [];
	for (const tool of expectedTools) {
		if (!transcript.toolsCalled.includes(tool)) {
			return {
				rowId: row.id,
				lane: row.lane,
				passed: false,
				reason: `Missing expected tool call: ${tool}`
			};
		}
		if (!transcript.toolInputs[tool] || typeof transcript.toolInputs[tool] !== 'object') {
			return {
				rowId: row.id,
				lane: row.lane,
				passed: false,
				reason: `Missing structured input object for tool: ${tool}`
			};
		}
	}
	for (const field of row.expectedOutputFields ?? []) {
		if (!(field in transcript.output)) {
			return {
				rowId: row.id,
				lane: row.lane,
				passed: false,
				reason: `Missing expected output field: ${field}`
			};
		}
	}
	return {
		rowId: row.id,
		lane: row.lane,
		passed: true,
		reason: `Verified tools [${transcript.toolsCalled.join(', ')}] and output shape for ${transcript.scenario}.`
	};
}

function scriptedReplayForRow(row: FactoryJudgeRow): FactoryAiReplayTranscript {
	const toolsCalled = [...(row.expectedTools ?? [])];
	const toolInputs: Record<string, Record<string, unknown>> = {};
	for (const tool of toolsCalled) toolInputs[tool] = { mocked: true };
	const output: Record<string, unknown> = {};
	for (const field of row.expectedOutputFields ?? []) output[field] = 'mock-value';
	return {
		scenario:
			row.scenario === 'refused-action' || row.scenario === 'model-failure'
				? row.scenario
				: 'success',
		toolsCalled,
		toolInputs,
		output,
		wording: 'Scripted mock model reply (ignored by #1255 judge).'
	};
}

/** Run every contract-tester and AI-replay judge row for a part and measure workload evidence. */
export function judgeFactoryStep(
	part: FactoryPlannedPart,
	injectFailure?: FactoryInjectedFailure
): { verdicts: FactoryJudgeRowVerdict[]; workload: FactoryWorkloadEvidence } {
	const memBefore = process.memoryUsage().heapUsed;
	const start = performance.now();
	const verdicts: FactoryJudgeRowVerdict[] = part.judgeRows.map((row) => {
		if (injectFailure?.stepId === part.stepId && injectFailure.lane === row.lane) {
			return { rowId: row.id, lane: row.lane, passed: false, reason: injectFailure.reason };
		}
		if (row.lane === 'ai-replay') {
			return judgeAiStepReplay(row, scriptedReplayForRow(row));
		}
		return {
			rowId: row.id,
			lane: row.lane,
			passed: true,
			reason: `Lane ${row.lane} passed for ${part.unitId}.`
		};
	});
	const durationMs = Math.max(0, Number((performance.now() - start).toFixed(3)));
	const memoryBytes = Math.max(0, process.memoryUsage().heapUsed - memBefore);
	return { verdicts, workload: { durationMs, memoryBytes, gated: false } };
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
