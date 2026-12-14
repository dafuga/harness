// @harness-uid u_hbomlksj45
import { UnsupportedFieldUsage } from './uiFieldRefusal';
import { z } from 'zod';
import { fieldContext, targets } from './factoryUiFieldTypes';
import { fieldProgram } from './factoryUiFieldScope';
import { invalidFields } from './factoryUiFieldAccess';

const file = z.strictObject({
	path: z.string().min(1),
	content: z
		.string()
		.min(1)
		.max(1024 * 1024)
});
const candidate = z.strictObject({ files: z.array(file).min(1).max(100) });

function check(apis: unknown, code: unknown) {
	const input = candidate.parse(JSON.parse(z.string().parse(code)));
	const files = new Map(input.files.map((f) => [f.path, f.content]));
	if (files.size !== input.files.length) throw Error();
	const errors = new Set<string>();
	for (const api of targets.parse(apis)) {
		const source = files.get(api.path);
		if (!source || !files.delete(api.path)) throw Error();
		if (!api.props.length) continue;
		const fields = invalidFields(fieldContext(api) + fieldProgram(source));
		for (const field of fields) errors.add(field);
	}
	return [...errors].slice(0, 12);
}

const reasons = new WeakMap<Error, 'invalid pinned fields' | 'unsupported pinned field usage'>();
export function fieldCandidateReason(error: unknown) {
	return error instanceof Error ? reasons.get(error) : undefined;
}

/** The host supplies facts from readUiTargetApis, never from the generated reply. */
export function assertUiTargetFields(apis: unknown, code: unknown): void {
	let reason: ReturnType<typeof fieldCandidateReason>;
	let message = 'Unsupported or invalid pinned component field usage.';
	try {
		const errors = check(apis, code);
		if (!errors.length) return;
		reason = 'invalid pinned fields';
		message = 'Invalid pinned component fields: ' + errors.join(', ') + '.';
	} catch (error) {
		if (error instanceof UnsupportedFieldUsage) reason = 'unsupported pinned field usage';
		// Parser and type checker diagnostics can contain source or file paths.
	}
	const rejection = Object.assign(new Error(message), { code: 'PART_REVIEW_FAILED' });
	if (reason) reasons.set(rejection, reason);
	throw rejection;
}
