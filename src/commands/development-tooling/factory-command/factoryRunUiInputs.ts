import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';

function text(value: unknown) {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function validConcurrency(value: unknown) {
	return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 128;
}

function requirePin(inputs: Row) {
	const fields = ['name', 'item', 'from', 'target', 'mode', 'planCommit', 'planPath', 'planSha256'];
	const missing = fields.filter((key) => !text(inputs[key]));
	if (!Array.isArray(inputs.parts) || !inputs.parts.length) missing.push('parts');
	if (
		!inputs.approvedPlan ||
		typeof inputs.approvedPlan !== 'object' ||
		Array.isArray(inputs.approvedPlan)
	)
		missing.push('approvedPlan');
	if (!validConcurrency(inputs.concurrency)) missing.push('concurrency');
	if (missing.length)
		throw Object.assign(
			new ExpectedCliError('Missing or invalid UIBuildFactory inputs: ' + missing.join(', ')),
			{ code: 'E_MISSING_BUILD_INPUTS', missingInputs: missing }
		);
}

function pinnedName(pin: Row) {
	const approved = pin.approvedPlan as Row | undefined;
	const wiring = approved?.uiWiring as Row | undefined;
	return (
		text(approved?.name) ??
		text(wiring?.target) ??
		text((pin.uiWiring as Row | undefined)?.target) ??
		text(pin.name)
	);
}

/** Preserve CLI precedence, but reject a different component from the input pin. */
export function prepareUiBuildRunInputs(pin: Row, merged: Row, prepare: boolean) {
	const name = pinnedName(pin);
	if (name && text(merged.name) && name !== text(merged.name))
		throw Object.assign(new ExpectedCliError('UIBuildFactory name conflicts with the input pin.'), {
			code: 'E_INPUT_CONFLICT'
		});
	const count = merged.concurrency ?? 1;
	const concurrency =
		typeof count === 'string' && /^\d+$/.test(count.trim()) ? Number(count) : count;
	const inputs = {
		...merged,
		name: text(merged.name) ?? name,
		item: text(merged.item) ?? text(merged.trackerItem),
		concurrency
	};
	if (prepare) requirePin(inputs);
	return inputs;
}
