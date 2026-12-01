import type { CallShape, InvokeSpec } from './callRowSchema.types';
import { materialize, readPath } from './callRowValues';
import type { ValueContext } from './callRowValues.types';
import type { Exports, Performed, Target } from './callRowWorker.types';

function receiverOf(entry: unknown, shape: CallShape, context: ValueContext): Performed {
	if (!shape.construct) return { ok: true, value: entry };
	if (typeof entry !== 'function') {
		return { ok: false, reason: `Export ${shape.export} is not a class.` };
	}
	const args = shape.construct.map((item) => materialize(item, context));
	return { ok: true, value: Reflect.construct(entry, args) };
}

/**
 * What a call shape names: a function to call (an export, or a method on the new instance or on
 * the export), or a value (a construction without a method, or an export taken as it is).
 */
export function resolveTarget(
	exports: Exports,
	shape: CallShape & Pick<InvokeSpec, 'asValue'>,
	context: ValueContext
): Target {
	if (!Object.hasOwn(exports, shape.export)) {
		return { ok: false, reason: `${shape.export} is not exported by ${shape.file}.` };
	}
	const entry = exports[shape.export];
	if (shape.asValue) return { ok: true, value: entry };
	const receiver = receiverOf(entry, shape, context);
	if (!receiver.ok || (shape.construct && !shape.method)) return receiver;
	const target = shape.method ? readPath(receiver.value, [shape.method]) : entry;
	if (typeof target !== 'function') {
		const what = shape.method ? `${shape.export}.${shape.method}` : `Export ${shape.export}`;
		return { ok: false, reason: `${what} is not a function.` };
	}
	const self = shape.method ? receiver.value : undefined;
	return { ok: true, invoke: (args) => Reflect.apply(target, self, args) };
}

/** Runs one call shape: a function call, a construction, or a method call on the instance or export. */
export function perform(exports: Exports, shape: CallShape, context: ValueContext): Performed {
	const target = resolveTarget(exports, shape, context);
	if (!target.ok || !target.invoke) return target.ok ? { ok: true, value: target.value } : target;
	const args = (shape.args ?? []).map((item) => materialize(item, context));
	return { ok: true, value: target.invoke(args) };
}

export function isThenable(value: unknown): value is PromiseLike<unknown> {
	return typeof readPath(value, ['then']) === 'function';
}
