import { isDeepStrictEqual } from 'node:util';
import type { FactoryJudgeRowVerdict, FactoryStepFn } from './factoryBuild.types';
import type { FactoryJudgeRow, FactoryRequest } from './factoryPlan.types';
import type { Call } from './FactoryBuildFactory.requests.types';

const plain = (value: unknown) =>
	JSON.parse(JSON.stringify(value ?? {})) as Record<string, unknown>;

/**
 * The deps a step is given, logging every outside call in order as it is made: actions as
 * `family:action`, tools as `tools:name`, sub-factories as `callFactory`. The model is not one.
 */
function recordedDeps<T>(deps: T, calls: FactoryRequest[]): T {
	if (!deps) return deps;
	const log = (action: string, input: unknown) => calls.push({ action, input: plain(input) });
	const wrapped = Object.entries(deps as Record<string, unknown>).map(([name, value]) => {
		if (name === 'model') return [name, value];
		if (name === 'tools') return [name, recordTools(value as Record<string, Call>, log)];
		const call = (first: unknown, request?: unknown) => {
			if (name === 'callFactory') log(name, first);
			else log(`${name}:${String(first)}`, request);
			return (value as Call)(first, request);
		};
		return [name, call];
	});
	return Object.fromEntries(wrapped) as T;
}

/** The step with its outside calls logged into `calls` as it makes them. */
export function recordRequests(fn: FactoryStepFn) {
	const calls: FactoryRequest[] = [];
	const step: FactoryStepFn = (input, deps) => fn(input, recordedDeps(deps, calls));
	return { step, calls };
}

function recordTools(tools: Record<string, Call>, log: (action: string, input: unknown) => void) {
	return new Proxy(tools, {
		get: (target, name) => (input: unknown) => {
			log(`tools:${String(name)}`, input);
			return target[String(name)](input);
		}
	});
}

/**
 * The row's verdict once its outside calls count: stated calls must be exactly the ones made,
 * on a refused row too. Calls made by a row that states none are flagged as not checked.
 */
export function requestVerdict(
	row: FactoryJudgeRow,
	verdict: FactoryJudgeRowVerdict,
	calls: FactoryRequest[]
): FactoryJudgeRowVerdict {
	const expected = row.expect?.requests;
	if (!expected) return calls.length ? { ...verdict, requestsUnchecked: true } : verdict;
	if (!verdict.passed || isDeepStrictEqual(calls, expected.map(plainRequest))) return verdict;
	const reason = `Expected outside calls ${JSON.stringify(expected)}, got ${JSON.stringify(calls)}.`;
	return { ...verdict, passed: false, reason };
}

const plainRequest = ({ action, input }: FactoryRequest) => ({ action, input: plain(input) });
