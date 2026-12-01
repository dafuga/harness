import type { InvokeSpec } from './callRowSchema.types';

type Field = keyof InvokeSpec;

function given(spec: InvokeSpec, fields: Field[]): Field | undefined {
	return fields.find((field) => spec[field] !== undefined);
}

/**
 * Fields that cannot be applied together. The reason names the field, and the row is
 * `not-expressible`: the tester never picks one reading of data that says two things.
 */
export function modeFault(spec: InvokeSpec): string | null {
	if (spec.asValue) {
		const extra = given(spec, ['construct', 'method', 'args', 'await']);
		if (extra)
			return `invoke.${extra} cannot be used with invoke.asValue: the export is not called.`;
	}
	return null;
}

/** An observation of `steps.<n>` must name a `then` step the row has. */
export function stepsFault(spec: InvokeSpec): string | null {
	const count = spec.then?.length ?? 0;
	const paths = (spec.expect.observe ?? []).map(({ value }) => value.split('.'));
	const stray = paths.find(([root, index]) => {
		if (root !== 'steps') return false;
		return !/^\d+$/.test(index ?? '') || Number(index) >= count;
	});
	return stray ? `Observation ${stray.join('.')} names no then step.` : null;
}
