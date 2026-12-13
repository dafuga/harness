// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join, resolve } from 'node:path';
import { toPascalCase } from '../../../core/case';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonValue, FactoryModelScript } from './factoryBuild.types';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import { directProviderCall, hostAccess } from './factoryBuildCode';
import { loadStepExport } from './factoryBuildCode';
import type { FactoryRunFlow, FactoryRunSpec, FactoryRunStepSpec } from './factoryRun.types';

/** Built-ins belong to the CLI installation. Never resolve them against the caller's project. */
export function builtinFactoryRoot(moduleUrl = import.meta.url): string {
	const dir = dirname(fileURLToPath(moduleUrl));
	return basename(dir) === 'dist' ? dirname(dir) : resolve(dir, '../../../..');
}

/** Read the factory plan: `--plan` or designs/factories/<Name>/factory.json. */
export function readRunSpec(root: string, name: string, planPath?: string): FactoryRunSpec {
	const path = resolve(root, planPath ?? join('designs', 'factories', name, 'factory.json'));
	if (!existsSync(path)) throw new ExpectedCliError(`No factory plan at ${path}.`);
	const spec = JSON.parse(readFileSync(path, 'utf8')) as FactoryRunSpec;
	if (!Array.isArray(spec.steps)) throw new ExpectedCliError(`${path} has no steps.`);
	return spec;
}

/** The named flow, or the first flow; a plan without flows runs every step in order. */
export function pickFlow(spec: FactoryRunSpec, flow?: string): FactoryRunFlow {
	const flows = spec.flows ?? [];
	if (flow) {
		const found = flows.find((f) => f.name === flow);
		if (!found) {
			const names = flows.map((f) => f.name).join(', ') || 'none';
			throw new ExpectedCliError(`Factory ${spec.name} has no flow "${flow}" (flows: ${names}).`);
		}
		return found;
	}
	return flows[0] ?? { name: 'all-steps', steps: spec.steps.map((s) => s.id) };
}

function readJson(path: string): unknown {
	return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Success-row ids from judge-rows.json, so mock scripts never come from a failure row. */
function successRowIds(dir: string): Set<string> | undefined {
	const rows = readJson(join(dir, 'judge-rows.json'));
	if (!Array.isArray(rows)) return undefined;
	const ok = rows.filter((r) => isRecord(r) && (r.scenario ?? 'success') === 'success');
	return new Set(ok.map((r) => String((r as { id: unknown }).id)));
}

/** The first success sample's `$model` and `$actions` scripts. */
function sampleScripts(dir: string): Omit<FactoryLoadedStep, 'fn'> {
	const samples = readJson(join(dir, 'samples.json'));
	const ok = successRowIds(dir);
	const rows = isRecord(samples)
		? Object.entries(samples).filter(([id, s]) => isRecord(s) && (!ok || ok.has(id)))
		: [];
	const values = rows.map(([, s]) => s as Record<string, unknown>);
	const model = values.find((s) => isRecord(s.$model))?.$model as FactoryModelScript | undefined;
	const actions = values.find((s) => isRecord(s.$actions))?.$actions;
	return { model, actions: (actions ?? {}) as Record<string, FactoryModelScript> };
}

/** Compile and import `<stepsDir>/<id>/<id>.ts`, refusing code that reaches a provider or the host. */
export async function loadRunStep(
	stepsDir: string,
	step: FactoryRunStepSpec
): Promise<FactoryLoadedStep> {
	const dir = join(stepsDir, step.id);
	const file = join(dir, `${step.id}.ts`);
	if (!existsSync(file)) throw new ExpectedCliError(`Step ${step.id} is not built: ${file}.`);
	const code = readFileSync(file, 'utf8');
	const loaded =
		directProviderCall(code) ??
		hostAccess(code) ??
		(await loadStepExport(code, `execute${toPascalCase(step.id)}`));
	if (typeof loaded === 'string') throw new ExpectedCliError(`Step ${step.id}: ${loaded}`);
	return { fn: loaded, ...sampleScripts(dir) };
}

const sectionLabel = 'plan-sections output: page main sections';
const nonEmptyLists = new Set([
	sectionLabel,
	'element-inventory.artboards',
	'element-inventory.artboards.elements'
]);

/** Array items in a sample show one variant (e.g. an AI step); other variants (a code step) legitimately omit variant-only fields such as `ai`. Union every sample item's fields, each optional, but keep declared types when present. */
function arrayItemSchema(sample: unknown[], path: string, depth: number): z.ZodType {
	const records = sample.filter(isRecord);
	if (!records.length || records.length !== sample.length)
		return outputSchema(sample[0], path, depth + 1);
	const keys = [...new Set(records.flatMap((rec) => Object.keys(rec)))];
	const fields = Object.fromEntries(
		keys.map((key) => {
			const holder = records.find((rec) => key in rec);
			return [key, outputSchema(holder?.[key], path + '.' + key, depth + 1).optional()];
		})
	);
	return z.looseObject(fields);
}

function outputSchema(sample: unknown, path: string, depth = 0): z.ZodType {
	if (depth >= 6) return z.unknown();
	if (Array.isArray(sample)) {
		const items = z.array(arrayItemSchema(sample, path, depth));
		return nonEmptyLists.has(path) ? items.min(1) : items;
	}
	if (sample !== null && typeof sample === 'object') {
		const fields = Object.entries(sample).map(([key, value]) => [
			key,
			outputSchema(value, path + '.' + key, depth + 1)
		]);
		return z.looseObject(Object.fromEntries(fields));
	}
	if (typeof sample === 'string') return z.string();
	if (typeof sample === 'boolean') return z.boolean();
	if (typeof sample === 'number') return z.number();
	return z.unknown();
}

const selectionKey = 'selected DOM elements per main section and shared component';
const cropsKey = 'union bounding box crops';
const label = z.string().trim().min(1);
const board = z.object({ id: label, width: z.number().optional(), height: z.number().optional() });
const box = z.looseObject({
	artboardId: label,
	x: z.int().nonnegative(),
	y: z.int().nonnegative(),
	width: z.int().positive(),
	height: z.int().positive()
});

function plannedKeys(facts: Record<string, unknown>) {
	const sections = z.array(z.object({ id: label })).min(1);
	const shared = z.array(z.object({ name: label })).parse(facts['plan-shared output']);
	const keys = [
		...sections.parse(facts['plan-sections output']).map((s) => s.id),
		...shared.map((s) => s.name)
	];
	if (new Set(keys.map((k) => k.toLowerCase())).size !== keys.length || keys.includes('__proto__'))
		throw new ExpectedCliError('Duplicate or invalid section ID or shared component name.');
	return keys;
}

function fits(crop: z.infer<typeof box>, boards: z.infer<typeof board>[]) {
	const match = boards.find((b) => b.id === crop.artboardId);
	if (!match) return !boards.length;
	const { width, height } = match;
	if (width && crop.x + crop.width > width) return false;
	if (height && crop.y + crop.height > height) return false;
	return crop.width !== width || crop.height !== height;
}

function cropFields(facts?: Record<string, unknown>) {
	const keys = facts ? plannedKeys(facts) : [];
	const boards = z.array(board).parse(facts?.['artboard captures'] ?? []);
	const key = keys.length ? z.enum(keys) : label;
	const schema = z
		.strictObject({
			[selectionKey]: z.record(key, z.looseObject({ selector: label, artboardId: label })),
			[cropsKey]: z.record(key, box)
		})
		.refine((row) => {
			const { [selectionKey]: selected, [cropsKey]: crops } = row;
			const names = Object.keys(crops);
			if (!names.length || names.length !== Object.keys(selected).length) return false;
			return names.every(
				(k) => selected[k]?.artboardId === crops[k].artboardId && fits(crops[k], boards)
			);
		}, 'Selections and crops must match by part and artboard and fit inside the capture.');
	const hint =
		'\nUse two flat maps keyed by exact section ID and shared component name. For every part select a DOM selector and crop its bounding box on the same artboardId. Use integer pixel coordinates, never a full board.';
	return { schema, hint, restore: (data: unknown) => data };
}

// Claude rejects descriptive property names. Alias the whole row so an existing field0 cannot collide.
export function stepFields(
	outputs: string[],
	model: string,
	sample: unknown,
	facts?: Record<string, unknown>
) {
	if (outputs.includes(selectionKey) && outputs.includes(cropsKey)) return cropFields(facts);
	const alias = model.startsWith('claude-') && outputs.some((key) => !/^[a-zA-Z0-9_-]+$/.test(key));
	const values = isRecord(sample) ? sample : {};
	const names = outputs.map((key, i) => (alias ? 'field' + i : key));
	const schema = z.object(
		Object.fromEntries(outputs.map((key, i) => [names[i], outputSchema(values[key], key)]))
	);
	const mapping = outputs.map((key, i) => [names[i], key] as const);
	const hint = alias
		? '\nUse these JSON property names for the corresponding outputs: ' +
			JSON.stringify(Object.fromEntries(mapping))
		: '';
	function restore(data: unknown) {
		if (!alias) return data;
		const parsed = schema.parse(data);
		return Object.fromEntries(mapping.map(([name, key]) => [key, parsed[name]]));
	}
	return { schema, hint, restore };
}

// The legacy replay contains numbered prose. New calls must follow the structured producer contract.
export function modelShape(name: string, step: FactoryRunStepSpec, sample?: FactoryJsonValue) {
	if (
		name === 'UIPlanFactory' &&
		step.id === 'plan-sections' &&
		step.outputs?.includes(sectionLabel)
	)
		return {
			[sectionLabel]: [{ id: 'section-id', title: 'Section title', content: 'Section content' }]
		};
	return sample;
}

export function shapeHint(shapeExample: unknown): string {
	if (shapeExample === undefined || (isRecord(shapeExample) && cropsKey in shapeExample)) return '';
	const json = JSON.stringify(shapeExample);
	if (!json) return '';
	const preview = json.length > 1500 ? `${json.slice(0, 1500)}...` : json;
	return `\n\nExpected output JSON shape (preserve these exact field names and array/object types, populated with real values from Facts):\n${preview}`;
}
