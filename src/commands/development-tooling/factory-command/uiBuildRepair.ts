// @harness-uid u_kw7hf3onif
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { fieldCandidateReason } from './factoryRunUiTargetFields';
import { moduleCandidateReason } from './uiModuleRefusal';
import { navigationCandidateReason } from './uiBuildNavigation';
import { clearCandidate, registerCandidateHost } from './uiCandidateRun';
import type { CandidateFeedback } from './uiCandidateRun.types';

const evidenceKeys = [
	'validated-request',
	'tracker-item',
	'initial-receipt',
	'settled-plan',
	'prepared-targets',
	'judge-rows',
	'dependency-waves',
	'wave-work',
	'ui-part-code',
	'module-test-result',
	'part-review-result',
	'landed-parts',
	'test-factory-result'
];

function classify(action: string, error: unknown): CandidateFeedback | undefined {
	if (action === 'module-tests:invoke') {
		const reason = moduleCandidateReason(error);
		if (reason) return { stage: 'module', reason };
	}
	if (action === 'part-tester:run') {
		const reason = fieldCandidateReason(error);
		if (reason) return { stage: 'fields', reason };
		return navigationCandidateReason(error);
	}
	return undefined;
}

/** Bind only this adapter's own pre-render refusals to the runner. No JSON input can opt in. */
export function buildRepair(evidence: Record<string, unknown>) {
	let rendering = false;
	let feedback: CandidateFeedback | undefined;
	const issued = new WeakMap<Error, CandidateFeedback>();
	function bind(host: FactoryOutsideAdapter) {
		const adapter: FactoryOutsideAdapter = async (family, action, request) => {
			try {
				return await host(family, action, request);
			} catch (error) {
				if (!rendering && error instanceof Error) {
					const result = classify(family + ':' + action, error);
					if (result) issued.set(error, result);
				}
				throw error;
			}
		};
		registerCandidateHost(adapter, {
			refusal: (error) => (error instanceof Error ? issued.get(error) : undefined),
			replace(reason) {
				clearCandidate(evidence);
				feedback = reason;
			}
		});
		return adapter;
	}
	return {
		bind,
		retain(outputs: Record<string, unknown>) {
			for (const key of evidenceKeys) if (Object.hasOwn(outputs, key)) evidence[key] = outputs[key];
		},
		beforeRender() {
			rendering = true;
		},
		codeFacts() {
			return feedback ? { 'candidate feedback': feedback } : {};
		}
	};
}
