import type { CallOutcome, FakeReply, FakeSpec, ScriptedError } from './callRowSchema';
import { compareExact, show } from './callRowValues';

export interface FakeTools {
	/** Row data to a real value. */
	value(data: unknown): unknown;
	/** A fresh instance of a scripted error. */
	error(spec: ScriptedError): unknown;
}

export interface FakeBook {
	fn(name: string): (...args: unknown[]) => unknown;
	/** What each fake received, for `fakes.<name>.callCount` and `fakes.<name>.calls` paths. */
	state(): Record<string, { callCount: number; calls: unknown[][] }>;
	/** The first way the fakes were used that the row does not allow. */
	problem(): CallOutcome | null;
}

function answer(reply: FakeReply, args: unknown[], tools: FakeTools): unknown {
	if ('returns' in reply) return tools.value(reply.returns);
	if ('resolves' in reply) return Promise.resolve(tools.value(reply.resolves));
	if ('returnsArg' in reply) return args[reply.returnsArg];
	if ('throws' in reply) throw tools.error(reply.throws);
	return Promise.reject(tools.error(reply.rejects));
}

function callsProblem(name: string, calls: unknown[][], expected: unknown[][]): CallOutcome | null {
	if (calls.length !== expected.length) {
		const reason = `Fake ${name} was called ${calls.length} times; the row expects exactly ${expected.length}.`;
		return { verdict: 'refused', stage: 'transcript', reason };
	}
	for (const [index, args] of calls.entries()) {
		const compared = compareExact(args, expected[index]);
		if (compared.equal) continue;
		const seen = `Call ${index + 1} to fake ${name} received ${show(args)}, not ${show(expected[index])}`;
		if (compared.unstatable) {
			const reason = `${seen}; the arguments hold ${compared.unstatable}, which row data cannot state.`;
			return { verdict: 'not-expressible', stage: 'transcript', reason };
		}
		return { verdict: 'refused', stage: 'transcript', reason: `${seen}.` };
	}
	return null;
}

/** Scripted stand-ins for injected dependencies. Every call is recorded, including during prepare. */
export function createFakes(specs: Record<string, FakeSpec>, tools: FakeTools): FakeBook {
	const calls = new Map(Object.keys(specs).map((name) => [name, [] as unknown[][]]));
	let overrun: string | undefined;
	const fns = new Map(
		Object.entries(specs).map(([name, spec]) => [
			name,
			(...args: unknown[]): unknown => {
				const seen = calls.get(name)!;
				const reply = spec.always ?? spec.replies?.[seen.length];
				seen.push(args);
				if (reply) return answer(reply, args, tools);
				overrun ??= `Fake ${name} was called ${seen.length} times, but the row scripts only ${spec.replies?.length ?? 0} replies.`;
				throw new Error(`Unscripted call to fake ${name}.`);
			}
		])
	);
	return {
		fn(name) {
			const fn = fns.get(name);
			if (!fn) throw new Error(`Unknown fake: ${name}`);
			return fn;
		},
		state() {
			return Object.fromEntries(
				[...calls].map(([name, seen]) => [name, { callCount: seen.length, calls: seen }])
			);
		},
		problem() {
			if (overrun) return { verdict: 'refused', stage: 'transcript', reason: overrun };
			for (const [name, spec] of Object.entries(specs)) {
				if (!spec.expectCalls) continue;
				const expected = spec.expectCalls.map((args) => tools.value(args) as unknown[]);
				const found = callsProblem(name, calls.get(name)!, expected);
				if (found) return found;
			}
			return null;
		}
	};
}
