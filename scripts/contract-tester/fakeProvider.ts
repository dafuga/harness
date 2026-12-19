import { isDeepStrictEqual } from 'node:util';
import type { FakeClock } from './fakeClock';

export class ContractTimeoutError extends Error {
	constructor(message = 'Provider call timed out.') {
		super(message);
		this.name = 'TimeoutError';
	}
}

export interface FakeCallLogEntry {
	seq: number;
	provider: string;
	operation: string;
	args: unknown[];
	outcome: 'value' | 'undefined' | 'throws' | 'timeout';
	atMs?: number;
}

export type FakeProviderOutcome =
	| { value: unknown }
	| { undefined: true }
	| { throws: { class: string; message: string } }
	| { timeout: { message?: string; afterMs?: number } };

export interface FakeProviderStep {
	provider: string;
	operation: string;
	args: unknown[];
	expect: FakeProviderOutcome;
}

export interface FakeProviderMemberSpec {
	operation: string;
	async?: boolean;
}

export type BuiltInErrorConstructor = new (message?: string) => Error;

const DEFAULT_ERRORS = new Map<string, BuiltInErrorConstructor>([
	['Error', Error],
	['TypeError', TypeError],
	['RangeError', RangeError],
	['ReferenceError', ReferenceError],
	['SyntaxError', SyntaxError],
	['URIError', URIError],
	['TimeoutError', ContractTimeoutError]
]);

export function resolveBuiltInError(name: string): BuiltInErrorConstructor {
	const ctor = DEFAULT_ERRORS.get(name);
	if (!ctor) throw new Error(`Unknown built-in error class: ${name}`);
	return ctor;
}

function outcomeKind(expect: FakeProviderOutcome): FakeCallLogEntry['outcome'] {
	if ('throws' in expect) return 'throws';
	if ('timeout' in expect) return 'timeout';
	return 'value' in expect ? 'value' : 'undefined';
}

export function createScriptedFakeProviders(
	script: readonly FakeProviderStep[],
	options: { clock?: FakeClock } = {}
) {
	let next = 0;
	let failure: Error | undefined;
	const logEntries: FakeCallLogEntry[] = [];

	function unexpected(detail: string): never {
		failure ??= new Error(detail);
		throw failure;
	}

	function invoke(provider: string, operation: string, args: unknown[]): unknown {
		const expected = script[next];
		if (
			expected?.provider !== provider ||
			expected.operation !== operation ||
			!isDeepStrictEqual(args, expected.args)
		) {
			unexpected(`Unexpected dependency interaction at ${next + 1}: ${provider}/${operation}.`);
		}
		next++;
		const entry: FakeCallLogEntry = {
			seq: next,
			provider,
			operation,
			args: structuredClone(args),
			outcome: outcomeKind(expected.expect),
			...(options.clock ? { atMs: options.clock.now() } : {})
		};
		logEntries.push(entry);
		return applyOutcome(expected.expect, options.clock);
	}

	function createProxy(id: string, members: Record<string, FakeProviderMemberSpec>) {
		const result = Object.create(null) as Record<string, unknown>;
		for (const [member, { operation, async }] of Object.entries(members)) {
			result[member] = async
				? async (...args: unknown[]) => invoke(id, operation, args)
				: (...args: unknown[]) => invoke(id, operation, args);
		}
		return new Proxy(Object.freeze(result), {
			get(target, member) {
				if (Object.hasOwn(target, member)) return Reflect.get(target, member);
				return unexpected(`Unexpected dependency member: ${id}/${String(member)}.`);
			}
		});
	}

	return {
		invoke,
		createProxy,
		callLog: (): FakeCallLogEntry[] => logEntries.map((entry) => ({ ...entry })),
		check() {
			if (failure) throw failure;
			if (next !== script.length) {
				throw new Error(`${script.length - next} expected dependency interactions were unused.`);
			}
		}
	};
}

function applyOutcome(expect: FakeProviderOutcome, clock?: FakeClock): unknown {
	if ('throws' in expect) {
		const ErrorClass = resolveBuiltInError(expect.throws.class);
		throw new ErrorClass(expect.throws.message);
	}
	if ('timeout' in expect) {
		if (expect.timeout.afterMs !== undefined && clock) {
			clock.advance(expect.timeout.afterMs);
		}
		throw new ContractTimeoutError(expect.timeout.message);
	}
	return 'value' in expect ? expect.value : undefined;
}
