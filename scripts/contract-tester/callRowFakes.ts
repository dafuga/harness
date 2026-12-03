// @harness-uid u_tsg2cv5p5c
import type { CallOutcome, FakeReply, FakeSpec } from './callRowSchema.types';
import { compareExact, show } from './callRowValues';
import { FakeCallError } from './FakeCallError';
import type { FakeTools, FakeBook } from './callRowFakes.types';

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
				throw new FakeCallError(`Unscripted call to fake ${name}.`);
			}
		])
	);
	return {
		fn(name) {
			const fn = fns.get(name);
			if (!fn) throw new FakeCallError(`Unknown fake: ${name}`);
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
