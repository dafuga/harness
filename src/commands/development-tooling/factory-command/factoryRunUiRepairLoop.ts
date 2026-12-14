import {
	checkCoordinatorForbiddenLiterals,
	classifyVisualRepairFailure,
	DETERMINISTIC_STOP_RE,
	extractVisualFindings,
	findingFingerprint,
	resolveFailingOwnerParts
} from './factoryRunUiRepairClassify';
import type {
	UiVisualRepairBrief,
	UiVisualRepairRound,
	UiVisualRepairTriggerStep
} from './factoryRunUiRepairLoop.types';

export type {
	UiVisualRepairBrief,
	UiVisualRepairRound,
	UiVisualRepairTriggerStep
} from './factoryRunUiRepairLoop.types';
export {
	buildVisualRepairPrompt,
	checkCoordinatorForbiddenLiterals,
	classifyVisualRepairFailure,
	extractForbiddenFindingsLiterals,
	extractVisualFindings,
	resolveFailingOwnerParts
} from './factoryRunUiRepairClassify';

const MAX_VISUAL_REPAIR_ROUNDS = 3;
const MAX_TRANSPORT_RETRIES = 2;

export function isVisualRepairTriggerStep(stepId: string): stepId is UiVisualRepairTriggerStep {
	return stepId === 'test-part-and-eye-review' || stepId === 'run-test-factory';
}

async function retryTransportIfNeeded(args: {
	err: string;
	roundNum: number;
	triggerStep: UiVisualRepairTriggerStep;
	bag: Record<string, unknown>;
	rounds: UiVisualRepairRound[];
	runStep: (stepId: string) => Promise<{ failed: boolean; error?: string }>;
}): Promise<{ resolved: boolean; recovered?: boolean; error: string }> {
	const { err, roundNum, triggerStep, bag, rounds, runStep } = args;
	if (DETERMINISTIC_STOP_RE.test(err)) {
		delete bag._uiVisualRepair;
		return { resolved: true, recovered: false, error: err };
	}
	let latest = err;
	for (let attempt = 1; attempt <= MAX_TRANSPORT_RETRIES; attempt += 1) {
		if (DETERMINISTIC_STOP_RE.test(latest)) {
			delete bag._uiVisualRepair;
			return { resolved: true, recovered: false, error: latest };
		}
		const c = classifyVisualRepairFailure(latest);
		if (c.kind !== 'transport-retry') return { resolved: false, error: latest };
		const retry = await runStep(triggerStep);
		rounds.push({
			round: roundNum === 0 ? 1 : roundNum,
			triggerStep,
			kind: 'transport-retry',
			failingPart: c.failingPart,
			reason: c.findings.slice(0, 300),
			outcome: retry.failed ? 'failed' : 'passed'
		});
		if (!retry.failed) {
			delete bag._uiVisualRepair;
			return { resolved: true, recovered: true, error: latest };
		}
		latest = retry.error ?? latest;
	}
	if (classifyVisualRepairFailure(latest).kind === 'transport-retry') {
		delete bag._uiVisualRepair;
		return { resolved: true, recovered: false, error: latest };
	}
	return { resolved: false, error: latest };
}

export async function runUiVisualRepairLoop(input: {
	triggerStep: UiVisualRepairTriggerStep;
	initialError: string;
	coordinatorFindings?: string;
	bag: Record<string, unknown>;
	runStep: (stepId: string) => Promise<{ failed: boolean; error?: string }>;
}): Promise<{ recovered: boolean; rounds: UiVisualRepairRound[]; lastError?: string }> {
	const rounds: UiVisualRepairRound[] = [];
	let currentError = input.initialError;
	const initialTransport = await retryTransportIfNeeded({
		err: currentError,
		roundNum: 0,
		triggerStep: input.triggerStep,
		bag: input.bag,
		rounds,
		runStep: input.runStep
	});
	if (initialTransport.resolved) {
		return initialTransport.recovered
			? { recovered: true, rounds }
			: { recovered: false, rounds, lastError: initialTransport.error };
	}
	currentError = initialTransport.error;

	const replaySteps =
		input.triggerStep === 'run-test-factory'
			? ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review', 'land-wave', 'run-test-factory']
			: ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review'];

	const seenFindings: Array<{ round: number; findings: string; fingerprint: string }> = [];
	let lastBrowserError = currentError;
	let lastPassingCode = typeof input.bag['ui-part-code'] === 'string' ? input.bag['ui-part-code'] : '';

	for (let round = 1; round <= MAX_VISUAL_REPAIR_ROUNDS; round++) {
		const classified = classifyVisualRepairFailure(currentError);
		const currentFp = findingFingerprint(classified.findings);
		const priorFindings = seenFindings.map(({ round: r, findings }) => ({ round: r, findings }));
		seenFindings.push({ round: round - 1, findings: classified.findings, fingerprint: currentFp });

		const isLastRound = round === MAX_VISUAL_REPAIR_ROUNDS;
		const effort: 'medium' | 'high' = isLastRound ? 'high' : 'medium';
		const previousCode = lastPassingCode;
		const ownerParts = resolveFailingOwnerParts(classified.findings, classified.failingPart, previousCode);
		const failingPart = ownerParts[0] ?? classified.failingPart;
		const brief: UiVisualRepairBrief = {
			round,
			triggerStep: input.triggerStep,
			failingPart,
			...(ownerParts.length ? { failingParts: ownerParts } : {}),
			...(input.coordinatorFindings ? { coordinatorFindings: input.coordinatorFindings } : {}),
			findings: classified.findings,
			...(priorFindings.length ? { priorFindings } : {}),
			previousCode,
			effort,
			...(isLastRound ? { preferFallbackModel: true } : {})
		};
		input.bag._uiVisualRepair = brief;

		let roundFailed = false;
		let failedStepId: string | undefined;
		let roundError: string | undefined;
		for (const stepId of replaySteps) {
			const stepRes = await input.runStep(stepId);
			if (stepRes.failed) {
				roundFailed = true;
				failedStepId = stepId;
				roundError = stepRes.error ?? `${stepId} failed`;
				break;
			}
			if (stepId === 'code-part' && input.coordinatorFindings) {
				const newCode = typeof input.bag['ui-part-code'] === 'string' ? input.bag['ui-part-code'] : '';
				const literalIssues = checkCoordinatorForbiddenLiterals(input.coordinatorFindings, newCode);
				if (literalIssues.length) {
					roundFailed = true;
					failedStepId = 'code-part';
					roundError = literalIssues.join(' ; ');
					break;
				}
			}
			if (stepId === 'run-module-unit-tests' && typeof input.bag['ui-part-code'] === 'string') {
				lastPassingCode = input.bag['ui-part-code'];
			}
		}

		rounds.push({
			round,
			triggerStep: input.triggerStep,
			kind: 'visual-repair',
			failingPart,
			reason: classified.findings.slice(0, 300),
			...(roundFailed && roundError ? { resultError: extractVisualFindings(roundError).slice(0, 300) } : {}),
			effort,
			outcome: roundFailed ? 'failed' : 'passed'
		});

		if (!roundFailed) {
			delete input.bag._uiVisualRepair;
			return { recovered: true, rounds };
		}
		if (failedStepId === 'code-part' || failedStepId === 'run-module-unit-tests') {
			// Repair introduced wiring/compile faults (worse than the 0-finding passing base):
			// revert to the passing base and resend ONLY the browser findings on the next round.
			input.bag['ui-part-code'] = lastPassingCode;
			delete input.bag._uiCodeRepairState;
			currentError = lastBrowserError;
			continue;
		}
		currentError = roundError ?? currentError;
		lastBrowserError = currentError;
		const midTransport = await retryTransportIfNeeded({
			err: currentError,
			roundNum: round,
			triggerStep: input.triggerStep,
			bag: input.bag,
			rounds,
			runStep: input.runStep
		});
		if (midTransport.resolved) {
			return midTransport.recovered
				? { recovered: true, rounds }
				: { recovered: false, rounds, lastError: midTransport.error };
		}
		currentError = midTransport.error;

		const nextClassified = classifyVisualRepairFailure(currentError);
		if (nextClassified.kind === 'visual-repair') {
			const nextFp = findingFingerprint(nextClassified.findings);
			const prevSame = seenFindings.find(
				(entry, idx) => entry.fingerprint === nextFp && idx < seenFindings.length - 1
			);
			const between = prevSame ? seenFindings[seenFindings.length - 1] : undefined;
			if (prevSame && between && between.fingerprint !== nextFp) {
				const contradiction = `Contradicting findings across repair rounds: round ${prevSame.round} (${prevSame.findings.slice(0, 160)}) was fixed in round ${between.round} (${between.findings.slice(0, 160)}) but returned after round ${round} (${nextClassified.findings.slice(0, 160)}); stopping instead of burning remaining rounds.`;
				rounds[rounds.length - 1] = { ...rounds[rounds.length - 1], reason: contradiction.slice(0, 300) };
				delete input.bag._uiVisualRepair;
				return { recovered: false, rounds, lastError: contradiction };
			}
		}
	}

	delete input.bag._uiVisualRepair;
	return { recovered: false, rounds, lastError: currentError };
}
