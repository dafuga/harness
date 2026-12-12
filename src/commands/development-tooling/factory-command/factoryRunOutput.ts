// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { FactoryRunModelRequest } from './factoryRun.types';

export function modelError(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

const sectionKey = 'plan-sections output: page main sections';
const section = z.strictObject({
	id: z.string(),
	title: z.string(),
	content: z.string(),
	componentName: z.string(),
	sharedDependencies: z.array(z.string()),
	path: z.string(),
	test: z.string().nullable(),
	rows: z.array(z.union([z.string(), z.strictObject({ text: z.string() })])).nullable(),
	hash: z.string().nullable()
});

function object(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A dynamic map or an unsupported node must never turn into a closed empty object.
function closedSchema(node: unknown): boolean {
	if (!object(node)) return false;
	if (Array.isArray(node.anyOf)) return node.anyOf.every(closedSchema);
	if (node.type === 'array') return closedSchema(node.items);
	if (node.type !== 'object') {
		const types = Array.isArray(node.type) ? node.type : [node.type];
		return types.every((type) => ['string', 'boolean', 'number', 'integer', 'null'].includes(type));
	}
	if (node.additionalProperties) return false;
	const { properties, required } = node;
	if (!object(properties) || !Array.isArray(required)) return false;
	if (
		!Object.entries(properties).every(
			([key, child]) => required.includes(key) && closedSchema(child)
		)
	)
		return false;
	node.additionalProperties = false;
	return true;
}

function outputShape(request: FactoryRunModelRequest) {
	const options = { io: 'input', unrepresentable: 'any' } as const;
	const source = z.toJSONSchema(request.schema, options);
	const sections = request.stepId === 'plan-sections' && source.properties?.[sectionKey];
	const schema = sections
		? z.toJSONSchema(z.strictObject({ [sectionKey]: z.array(section).min(1) }), options)
		: globalThis.structuredClone(source);
	const strict = schema.type === 'object' && closedSchema(schema);
	const hint = sections
		? ' Use null for test, rows or hash when absent. Never invent evidence.'
		: '';
	return { schema: strict ? schema : source, strict, hint };
}

export async function subscriptionInput(cwd: string, request: FactoryRunModelRequest) {
	let format = 'Return raw text only.';
	const args: string[] = [];
	if (request.outputMode !== 'text') {
		const { schema, strict, hint } = outputShape(request);
		const json = JSON.stringify(schema);
		format = 'Return only JSON matching this schema: ' + json + hint;
		if (strict) {
			const path = join(cwd, 'output-schema.json');
			await writeFile(path, json, { mode: 0o600, flag: 'wx' });
			args.push('--output-schema', path);
		}
	}
	return {
		input: [request.systemPrompt, request.prompt, format].filter(Boolean).join('\n\n'),
		args
	};
}

// Paths can contain model-generated map keys. Report only fixed contract vocabulary.
const safeFields = new Set([
	sectionKey,
	'id',
	'title',
	'content',
	'componentName',
	'sharedDependencies',
	'path',
	'test',
	'rows',
	'hash',
	'vision-checked crops',
	'crop batch verdicts',
	'artboardId',
	'batchId',
	'status',
	'issues',
	'verdict',
	'notes',
	'selector',
	'x',
	'y',
	'width',
	'height',
	'ui-part-code'
]);

function cropCode(stepId: string, issue: z.core.$ZodIssue) {
	if (stepId !== 'select-and-crop') return undefined;
	const field = issue.path.at(-1);
	if (issue.code === 'invalid_value' && field === 'artboardId') return 'E_CROP_BOARD_MISMATCH';
	if (issue.code === 'too_small' && ['x', 'y', 'width', 'height'].some((key) => key === field))
		return 'E_CROP_OUT_OF_BOUNDS';
	return issue.code === 'custom' ? customCropCode(issue) : undefined;
}

function customCropCode(issue: z.core.$ZodIssueCustom) {
	const field = issue.path.at(-1);
	if (
		issue.path.length === 1 &&
		field === 'union bounding box crops' &&
		issue.params?.diagnostic === 'E_CROP_SECTION_OVERLAP'
	)
		return 'E_CROP_SECTION_OVERLAP';
	if (field === 'selector' && issue.params?.diagnostic === 'E_CROP_SHARED_SELECTOR_COUNT')
		return 'E_CROP_SHARED_SELECTOR_COUNT';
	const allowed = ['E_CROP_BOARD_MISMATCH', 'E_CROP_OUT_OF_BOUNDS', 'E_CROP_FULL_BOARD'];
	return allowed.find((code) => issue.params?.diagnostic === code);
}

function mismatch(error: unknown, stepId: string) {
	if (!(error instanceof z.ZodError)) return 'schema mismatch';
	const names = new Set<string>();
	const codes = new Set<string>();
	for (const issue of error.issues) {
		const code = cropCode(stepId, issue);
		if (code) codes.add(code);
		for (const key of issue.path)
			if (typeof key === 'string' && safeFields.has(key)) names.add(key);
	}
	const count = error.issues.length;
	const fields = names.size ? ', fields ' + [...names].join(', ') : '';
	const detail = codes.size ? ', ' + [...codes].join(', ') : '';
	return `schema mismatch (${count} issue${count === 1 ? '' : 's'}${fields}${detail})`;
}

export function subscriptionData(request: FactoryRunModelRequest, output: string) {
	if (!output.trim()) throw modelError('E_MODEL_OUTPUT', 'Codex returned empty output.');
	let value: unknown = output;
	if (request.outputMode !== 'text') {
		try {
			value = JSON.parse(output);
		} catch {
			throw modelError('E_MODEL_OUTPUT', 'Codex returned invalid JSON.');
		}
	}
	try {
		return request.schema.parse(value);
	} catch (error) {
		throw modelError('E_MODEL_OUTPUT', 'Codex response ' + mismatch(error, request.stepId) + '.');
	}
}
