// @harness-uid u_kw7hf3onif
import type {
	FactoryJudgeOptions,
	FactoryJudgeRowVerdict,
	FactoryJsonRecord,
	FactoryRowOutcome,
	FactoryStepCall,
	FactoryStepFn
} from './factoryBuild.types';
import { scriptedFactoryDeps } from './factoryBuildDeps';
import { isAiPart, outsideActionFamilies } from './factoryBuildJudge';
import { isRecord, splitScripts } from './factoryBuildRowSamples';
import type { FactoryPlannedPart } from './factoryPlan.types';

function valueKind(val: unknown): string {
	if (Array.isArray(val)) return 'array';
	if (val === null) return 'null';
	return typeof val;
}

/** Prompt lines showing concrete outputs produced by earlier waves for matching inputs. */
export function upstreamOutputLines(
	inputs: string[],
	upstreamOutputs?: FactoryJsonRecord
): string[] {
	if (!upstreamOutputs) return [];
	const unique = [
		...new Set(inputs.flatMap((n) => n.split('|')).filter((k) => k in upstreamOutputs))
	];
	if (unique.length === 0) return [];
	const lines = unique.map((key) => {
		const val = upstreamOutputs[key];
		const json = JSON.stringify(val);
		const preview = json && json.length > 500 ? `${json.slice(0, 500)}...` : json;
		return `  - ${key} (${valueKind(val)}): ${preview}`;
	});
	return [
		'Upstream step outputs (earlier waves actually produce these exact types/values; your code MUST accept them without failing):',
		...lines
	];
}

function mergeUpstreamInputs(
	inputs: string[],
	baseInput: Record<string, unknown>,
	upstream: Record<string, unknown>
): { seamInput: Record<string, unknown>; matchedKeys: string[] } {
	const matchedKeys: string[] = [];
	const seamInput: Record<string, unknown> = { ...baseInput };
	for (const name of inputs) {
		if (name in upstream) {
			seamInput[name] = upstream[name];
			matchedKeys.push(name);
			continue;
		}
		const alt = name.includes('|') ? name.split('|').find((k) => k in upstream) : undefined;
		if (!alt) continue;
		seamInput[name] = upstream[alt];
		seamInput[alt] = upstream[alt];
		matchedKeys.push(alt);
	}
	return { seamInput, matchedKeys };
}

function seamShapeReason(part: FactoryPlannedPart, value: unknown): string | undefined {
	if (!isRecord(value)) return 'Returned no output object.';
	const missing = part.contract.outputs.find((field) => !(field in value));
	if (missing) return `Missing output field: ${missing}`;
	const unknown = Object.keys(value).find((field) => !part.contract.outputs.includes(field));
	return unknown ? `Unknown output field: ${unknown}` : undefined;
}

function seamOutcomeResult(
	part: FactoryPlannedPart,
	outcome: FactoryRowOutcome,
	matchedKeys: string[],
	ai: boolean
): { verdict?: FactoryJudgeRowVerdict; output?: Record<string, unknown> } {
	const lane = ai ? ('ai-replay' as const) : ('call' as const);
	const keys = matchedKeys.join(', ');
	if (outcome.error) {
		return {
			verdict: {
				rowId: '__upstream_seam__',
				lane,
				passed: false,
				reason: `Inter-step seam failure with upstream outputs [${keys}]: ${outcome.error.message}`
			}
		};
	}
	const bad = seamShapeReason(part, outcome.value);
	if (bad) {
		return {
			verdict: {
				rowId: '__upstream_seam__',
				lane,
				passed: false,
				reason: `Inter-step seam shape failure with upstream outputs [${keys}]: ${bad}`
			}
		};
	}
	return { output: isRecord(outcome.value) ? outcome.value : undefined };
}

const ROW_TIMEOUT_MS = 5_000;

/** Run one step call with a bounded timeout, returning either its value or its error. */
export async function settleStepCall(run: FactoryStepCall): Promise<FactoryRowOutcome> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`timed out after ${ROW_TIMEOUT_MS}ms`)),
			ROW_TIMEOUT_MS
		);
	});
	try {
		return { value: await Promise.race([run(), timeout]) };
	} catch (error) {
		const err = error as { message?: unknown; code?: unknown };
		return { error: { message: String(err?.message ?? error), code: err?.code } };
	} finally {
		clearTimeout(timer);
	}
}

/** Verify that a built step accepts concrete outputs produced by earlier waves on its declared inputs. */
export async function judgeUpstreamSeam(
	part: FactoryPlannedPart,
	fn: FactoryStepFn,
	baseSample: FactoryJsonRecord,
	options: FactoryJudgeOptions
): Promise<{ verdict?: FactoryJudgeRowVerdict; output?: FactoryJsonRecord }> {
	if (!options.upstreamOutputs) return {};
	const { input, script, actions } = splitScripts(baseSample);
	const { seamInput, matchedKeys } = mergeUpstreamInputs(
		part.contract.inputs,
		input,
		options.upstreamOutputs
	);
	if (matchedKeys.length === 0) return {};
	const families = outsideActionFamilies(part, options.outsideActions);
	const ai = isAiPart(part);
	const scripted =
		ai || families.length > 0
			? scriptedFactoryDeps({
					fields: part.contract.outputs,
					wording: options.wording ?? 'Scripted reply.',
					families,
					model: script,
					actions
				})
			: undefined;
	const outcome = await settleStepCall(() => fn(seamInput, scripted?.deps));
	return seamOutcomeResult(part, outcome, matchedKeys, ai);
}
