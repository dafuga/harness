import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	pickFlow,
	readRunSpec
} from '../../src/commands/development-tooling/factory-command/factoryRunLoad';

function readJson(path: string) {
	return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
}

// The first flow can be a short circuit, such as keeping an already approved canvas.
export function gateFlow(spec: ReturnType<typeof readRunSpec>) {
	const ai = new Set(spec.steps.filter((step) => step.kind === 'ai').map((step) => step.id));
	return spec.flows?.find((flow) => flow.steps.some((id) => ai.has(id)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// One flow shares one input bag, so samples for an input consumed by several
// steps must be unioned or later consumers lose the fields they require.
function mergeSampleValue(existing: unknown, incoming: unknown): unknown {
	if (Array.isArray(existing) && Array.isArray(incoming)) {
		const merged = [...existing];
		const seen = new Set(existing.map((entry) => JSON.stringify(entry)));
		for (const entry of incoming) {
			const key = JSON.stringify(entry);
			if (!seen.has(key)) {
				seen.add(key);
				merged.push(entry);
			}
		}
		return merged;
	}
	if (isRecord(existing) && isRecord(incoming)) {
		const merged = { ...existing };
		for (const [key, value] of Object.entries(incoming))
			merged[key] = key in merged ? mergeSampleValue(merged[key], value) : value;
		return merged;
	}
	return existing;
}

function stepSample(root: string, name: string, step: string) {
	const dir = join(root, 'output/built-factories', name, 'steps', step);
	const rows = readJson(join(dir, 'judge-rows.json'));
	const samples = readJson(join(dir, 'samples.json'));
	const success = Array.isArray(rows)
		? new Set(rows.filter((row) => (row.scenario ?? 'success') === 'success').map((row) => row.id))
		: undefined;
	const id = Object.keys(samples ?? {}).find((key) => !success || success.has(key));
	const sample = id === undefined ? undefined : samples[id];
	const values = Object.fromEntries(
		Object.entries(sample ?? {}).filter(([key]) => !key.startsWith('$'))
	);
	// The capture fixture is a one-pixel PNG. Keep the matching source text for infer-data.
	if (name === 'PlanFactory' && step === 'load-and-capture') {
		const text = sample?.$actions?.['read-design:read']?.reply?.content;
		if (typeof text === 'string') values['design-description'] = text;
	}
	return values;
}

export function targetSample(root: string, name: string) {
	const spec = readRunSpec(root, name);
	const available: Record<string, unknown> = {};
	const produced = new Set<string>();
	for (const id of (gateFlow(spec) ?? pickFlow(spec)).steps) {
		const step = spec.steps.find((entry) => entry.id === id);
		if (!step) continue;
		for (const [key, value] of Object.entries(stepSample(root, name, id))) {
			if (produced.has(key)) continue;
			available[key] = Object.hasOwn(available, key)
				? mergeSampleValue(available[key], value)
				: value;
		}
		for (const output of step.outputs ?? []) {
			produced.add(output);
			produced.add(output.split(': ')[0]!);
		}
	}
	return available;
}
