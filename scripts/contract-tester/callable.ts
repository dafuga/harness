// @harness-uid u_g4mmknzqbl
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import type { BoundCall, NodeCase } from './caseSchema.types';
import type { PreparedTarget } from './callable.types';
import { resolveBuiltInError } from './fakeProvider';
import type { BuiltInErrorConstructor } from './fakeProvider.types';

export type { PreparedTarget };

export function builtInError(name: string): BuiltInErrorConstructor {
	return resolveBuiltInError(name);
}

export async function exportValue(source: string, name: string): Promise<unknown> {
	const exports: Record<string, unknown> = await import(pathToFileURL(source).href);
	if (!Object.hasOwn(exports, name)) throw new Error(`${name} is missing from owned source.`);
	return exports[name];
}

export async function prepareTarget(
	target: NodeCase['target'],
	construct?: unknown[]
): Promise<PreparedTarget> {
	const entry = await exportValue(target.source, target.export);
	if (typeof entry !== 'function') throw new Error(`Export ${target.export} is not callable.`);
	const { method: name } = target;
	if (!name)
		return { invoke: (...args: unknown[]): unknown => Reflect.apply(entry, undefined, args) };
	const access = 'access' in target ? target.access : undefined;
	const receiver = access === 'static' ? entry : Reflect.construct(entry, construct ?? []);
	return { invoke: bindMember(receiver, name, access), receiver };
}

export function bindMember(
	receiver: unknown,
	name: string,
	access?: 'get' | 'static'
): (...args: unknown[]) => unknown {
	if (access === 'get') {
		const getter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(receiver), name)?.get;
		if (!getter) throw new Error(`Member ${name} is not a getter.`);
		return (): unknown => Reflect.apply(getter, receiver, []);
	}
	const method = Reflect.get(receiver as object, name);
	if (typeof method !== 'function') throw new Error(`Method ${name} is not callable.`);
	return (...args: unknown[]): unknown => Reflect.apply(method, receiver, args);
}

export async function callable(target: NodeCase['target'], construct?: unknown[]) {
	return (await prepareTarget(target, construct)).invoke;
}

export async function assertCall(run: () => unknown, expect: BoundCall['expect']): Promise<void> {
	if ('throws' in expect) return assertThrow(run, expect.throws);
	const value = 'value' in expect ? expect.value : undefined;
	const actual = await run();
	if (!isDeepStrictEqual(actual, value))
		throw new Error('Returned value differs from exact expectation.');
}

async function assertThrow(
	run: () => unknown,
	{ class: name, message, source }: { class: string; message: string; source?: string }
): Promise<void> {
	const ctor = source ? await exportValue(source, name) : builtInError(name);
	if (typeof ctor !== 'function' || (ctor !== Error && !(ctor.prototype instanceof Error)))
		throw new Error(`Expected error class ${name} is not an Error constructor.`);
	try {
		await run();
	} catch (error) {
		if (
			error instanceof Error &&
			Object.getPrototypeOf(error) === ctor.prototype &&
			error.message === message
		)
			return;
		throw new Error(`Thrown value differs from exact ${name} expectation.`);
	}
	throw new Error(`Expected ${name}, but the call returned.`);
}
