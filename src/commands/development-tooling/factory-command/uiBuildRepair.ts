// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { checkUiTargetApis, type readUiTargetApis } from './factoryRunUiTargetApis';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { fieldCandidateReason } from './factoryRunUiTargetFields';
import { moduleCandidateReason } from './uiModuleRefusal';
import { navigationCandidateReason } from './uiBuildNavigation';
import { clearCandidate, registerCandidateHost } from './uiCandidateRun';
import type { CandidateFeedback } from './uiCandidateRun.types';

const apiTarget = { stage: z.literal('api'), path: z.string() };
export const apiIssue = z.union([
	z.strictObject({
		...apiTarget,
		prop: z.string(),
		reason: z.enum(['missing prop', 'prop type mismatch', 'prop optionality mismatch'])
	}),
	z.strictObject({
		...apiTarget,
		reason: z.enum(['unexpected required prop', 'unexpected optional prop'])
	})
]);

function verifiedIssue(result: unknown, apis: ReturnType<typeof readUiTargetApis>) {
	const parsed = apiIssue.safeParse(result);
	if (parsed.success) {
		const issue = parsed.data;
		const api = apis.find((target) => target.path === issue.path);
		if (api && (!('prop' in issue) || api.props.some((p) => p.name === issue.prop))) return issue;
	}
	throw Object.assign(Error('Invalid target API evidence.'), { code: 'INVALID_BUILD_REQUEST' });
}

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
		checkApi(root: string, commit: string, apis: ReturnType<typeof readUiTargetApis>) {
			const result = checkUiTargetApis(
				root,
				commit,
				evidence['prepared-targets'],
				evidence['ui-part-code']
			);
			if (result === undefined) return;
			const issue = verifiedIssue(result, apis);
			const error = Object.assign(
				new Error('Generated target does not preserve its pinned component API.'),
				{ code: 'PART_REVIEW_FAILED' }
			);
			if (!rendering) issued.set(error, issue);
			throw error;
		},
		beforeRender() {
			rendering = true;
		},
		codeFacts() {
			return feedback ? { 'candidate feedback': feedback } : {};
		}
	};
}
