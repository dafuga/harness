// @harness-uid u_ftl2cqn5o5
import { isDeepStrictEqual } from 'node:util';
import { builtInError } from './callable';
import type { Argument, NodeCase, Provider } from './caseSchema.types';

export function fakeDependencies(test: NodeCase) {
	const { fakes, providers } = test;
	let next = 0;
	let failure: Error | undefined;
	const objects = new Map(
		providers.map((provider) => [provider.id, makeFake(provider, invoke, unexpected)])
	);
	function unexpected(detail: string): never {
		failure ??= new Error(detail);
		throw failure;
	}

	function invoke(provider: string, operation: string, args: unknown[]): unknown {
		const expected = fakes[next];
		if (
			expected?.provider !== provider ||
			expected.operation !== operation ||
			!isDeepStrictEqual(args, expected.args)
		) {
			unexpected(`Unexpected dependency interaction at ${next + 1}: ${provider}/${operation}.`);
		}
		next++;
		if ('throws' in expected.expect) {
			const ErrorClass = builtInError(expected.expect.throws.class);
			throw new ErrorClass(expected.expect.throws.message);
		}
		return 'value' in expected.expect ? expected.expect.value : undefined;
	}

	return {
		args(input: Argument[], workspace?: string) {
			return input.map((argument) => resolveArgument(argument, objects, workspace));
		},
		check() {
			if (failure) throw failure;
			if (next !== fakes.length)
				throw new Error(`${fakes.length - next} expected dependency interactions were unused.`);
		}
	};
}

function resolveArgument(
	argument: Argument,
	objects: ReadonlyMap<string, unknown>,
	workspace?: string
) {
	if ('value' in argument) return argument.value;
	if ('undefined' in argument) return undefined;
	if ('workspace' in argument) {
		if (!workspace) throw new Error('Named workspace fixture was not initialized.');
		return workspace;
	}
	if (!objects.has(argument.fake)) throw new Error(`No transcript for ${argument.fake}.`);
	return objects.get(argument.fake);
}

function makeFake(
	provider: Provider,
	invoke: (provider: string, operation: string, args: unknown[]) => unknown,
	unexpected: (detail: string) => never
) {
	const result = Object.create(null) as Record<string, unknown>;
	for (const [member, { operation, async }] of Object.entries(provider.members)) {
		result[member] = async
			? async (...args: unknown[]) => invoke(provider.id, operation, args)
			: (...args: unknown[]) => invoke(provider.id, operation, args);
	}
	return new Proxy(Object.freeze(result), {
		get(target, member) {
			if (Object.hasOwn(target, member)) return Reflect.get(target, member);
			return unexpected(`Unexpected dependency member: ${provider.id}/${String(member)}.`);
		}
	});
}
