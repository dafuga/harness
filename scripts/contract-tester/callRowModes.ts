import type { InvokeSpec, RequestSpec } from './callRowSchema.types';

function given(spec: InvokeSpec, fields: (keyof InvokeSpec)[]): keyof InvokeSpec | undefined {
	return fields.find((field) => spec[field] !== undefined);
}

const EVENT_OWN = ['request', 'url', 'params', 'locals', 'platform'];

/** With `request` the judged call is the handler answering it; nothing else describes the call. */
function requestFault(spec: InvokeSpec, request: RequestSpec): string | null {
	const extra = given(spec, ['args', 'await', 'asValue', 'then']);
	if (extra) {
		return `invoke.${extra} cannot be used with invoke.request: the handler is called with the request.`;
	}
	if (request.body && ['GET', 'HEAD'].includes(request.method)) {
		return `invoke.request.body cannot be sent with ${request.method}.`;
	}
	const taken = Object.keys(request.event ?? {}).find((key) => EVENT_OWN.includes(key));
	return taken ? `invoke.request.event.${taken} is given by invoke.request.${taken}.` : null;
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
	if (spec.argv) {
		const extra = given(spec, ['args', 'await', 'asValue', 'then', 'request']);
		if (extra) {
			return `invoke.${extra} cannot be used with invoke.argv: the target is called with the program.`;
		}
	}
	return spec.request ? requestFault(spec, spec.request) : null;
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
