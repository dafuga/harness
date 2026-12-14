import { readFileSync } from 'node:fs';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryRunCliOptions } from './factoryRun.types';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function readPinFile(path?: string): Record<string, unknown> {
	return path ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>) : {};
}

function parseInputPairs(input?: readonly string[]): Record<string, unknown> {
	const pairs = (input ?? []).map((pair) => {
		const at = pair.indexOf('=');
		return at < 0 ? [pair, true] : [pair.slice(0, at), pair.slice(at + 1)];
	});
	return Object.fromEntries(pairs);
}

function extractPinComponentName(fileInputs: Record<string, unknown>): string | undefined {
	const approved = isRecord(fileInputs.approvedPlan) ? fileInputs.approvedPlan : undefined;
	const approvedWiring = approved && isRecord(approved.uiWiring) ? approved.uiWiring : undefined;
	const topWiring = isRecord(fileInputs.uiWiring) ? fileInputs.uiWiring : undefined;
	return (
		nonEmptyString(approved?.name) ??
		nonEmptyString(approvedWiring?.target) ??
		nonEmptyString(topWiring?.target) ??
		nonEmptyString(fileInputs.name)
	);
}

function isValidParts(value: unknown): boolean {
	if (Array.isArray(value)) return value.length > 0 && value.length <= 100;
	if (isRecord(value)) return Object.keys(value).length > 0;
	return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 1000;
}

function isValidConcurrency(value: unknown): boolean {
	if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= 128;
	if (typeof value === 'string' && /^[0-9]+$/.test(value.trim())) {
		const parsed = Number(value.trim());
		return Number.isInteger(parsed) && parsed >= 1 && parsed <= 128;
	}
	return false;
}

function collectMissingUiBuildInputs(merged: Record<string, unknown>): string[] {
	const missing: string[] = [];
	const name = nonEmptyString(merged.name);
	if (!name || name.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(name)) {
		missing.push('name');
	}
	if (!nonEmptyString(merged.from) && !isRecord(merged.from)) missing.push('from');
	if (!isValidParts(merged.parts)) missing.push('parts');
	if (!nonEmptyString(merged.target) && !isRecord(merged.target)) missing.push('target');
	if (!isValidConcurrency(merged.concurrency)) missing.push('concurrency');
	if (!nonEmptyString(merged.mode) && !isRecord(merged.mode)) missing.push('mode');
	const item = nonEmptyString(merged.item);
	if (!item || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item)) missing.push('item');
	if (typeof merged.mock !== 'boolean') missing.push('mock');
	return missing;
}

/**
 * Fill known UIBuildFactory defaults before validate-build-request runs:
 * name from pin, item from --tracker-item, concurrency 1, mock from --mock (default false).
 * Explicit values win; a name contradiction with the pin is refused; all missing fields are listed at once.
 */
export function prepareUiBuildRunInputs(
	factoryName: string,
	options: Partial<
		Pick<
			FactoryRunCliOptions,
			'inputs' | 'input' | 'goal' | 'from' | 'spec' | 'trackerItem' | 'mock' | 'resume'
		>
	>,
	env: Record<string, string | undefined> = process.env
): Record<string, unknown> {
	const fileInputs = readPinFile(options.inputs);
	const explicitPairs = parseInputPairs(options.input);
	const flags = Object.entries({
		goal: options.goal,
		spec: options.spec,
		from: options.from,
		trackerItem: options.trackerItem
	}).filter(([, v]) => v !== undefined);
	const merged: Record<string, unknown> = {
		...fileInputs,
		...explicitPairs,
		...Object.fromEntries(flags)
	};
	if (factoryName !== 'UIBuildFactory') return merged;

	const pinName = extractPinComponentName(fileInputs);
	const explicitName = nonEmptyString(explicitPairs.name);
	if (pinName && explicitName && explicitName !== pinName) {
		throw Object.assign(
			new ExpectedCliError(
				`Conflicting UIBuildFactory name: pin declares "${pinName}" but --input name is "${explicitName}".`
			),
			{ code: 'E_INPUT_CONFLICT' }
		);
	}
	if (!nonEmptyString(merged.name) && pinName) merged.name = pinName;
	if (!nonEmptyString(merged.item)) {
		const fromTracker = nonEmptyString(options.trackerItem) ?? nonEmptyString(merged.trackerItem);
		if (fromTracker) merged.item = fromTracker;
	}
	if (merged.concurrency === undefined || merged.concurrency === null || merged.concurrency === '') {
		merged.concurrency = 1;
	}
	if (typeof merged.mock !== 'boolean') {
		if (merged.mock === 'true') merged.mock = true;
		else if (merged.mock === 'false') merged.mock = false;
		else if (merged.mock === undefined) {
			merged.mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
		}
	}

	if (!options.resume) {
		const missing = collectMissingUiBuildInputs(merged);
		if (missing.length > 0) {
			throw Object.assign(
				new ExpectedCliError(
					`Missing or invalid UIBuildFactory inputs: ${missing.join(', ')} (provide via --inputs <pin>, --tracker-item <id>, or --input key=value).`
				),
				{ code: 'E_MISSING_BUILD_INPUTS', missingInputs: missing }
			);
		}
	}
	return merged;
}
