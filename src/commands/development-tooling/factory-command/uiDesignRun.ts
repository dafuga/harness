// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BuildOptions } from '../build-command/buildStages.types';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';

type Row = Record<string, unknown>;

const devices = ['desktop', 'tablet', 'phone'] as const;
const truthyText = ['true', '1', 'yes', 'on'];

export function truthyFlag(value: unknown): boolean {
	return (
		value === true ||
		value === 1 ||
		(typeof value === 'string' && truthyText.includes(value.trim().toLowerCase()))
	);
}

function textValue(value: unknown): string | undefined {
	const trimmed = typeof value === 'string' ? value.trim() : '';
	return trimmed.length ? trimmed : undefined;
}

function recordValue(value: unknown): Row | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Row)
		: undefined;
}

function recordsOf(value: unknown): Row[] {
	return Array.isArray(value)
		? value.flatMap((entry) => {
				const row = recordValue(entry);
				return row ? [row] : [];
			})
		: [];
}

function textFrom(row: Row, keys: string[]): string | undefined {
	return keys.flatMap((key) => {
		const text = textValue(row[key]);
		return text ? [text] : [];
	})[0];
}

/** Canonical design-mode run inputs: page/canvas/budget plus the user brief and publish switch. */
export function designInputs(
	options: Pick<BuildOptions, 'goal' | 'publish' | 'canvas'>,
	supplied: Row,
	info: { name: string; budget: number; item: unknown }
) {
	const goal = textValue(options.goal) ?? textFrom(supplied, ['goal', 'user-brief', 'brief']);
	const constraints = textFrom(supplied, ['design-constraints', 'constraints']);
	const explicitNoPublish =
		options.publish === false ||
		truthyFlag(supplied['no-publish']) ||
		truthyFlag(supplied['--no-publish']);
	const explicitPublish =
		options.publish === true ||
		truthyFlag(supplied.publish) ||
		truthyFlag(supplied['--publish']);
	const noPublish = explicitNoPublish || !explicitPublish;
	return {
		'page-name': info.name,
		'canvas-name': options.canvas ?? textValue(supplied['canvas-name']) ?? info.name,
		'budget-usd': info.budget,
		'tracker-item': info.item,
		'no-publish': noPublish,
		...(goal ? { goal, 'user-brief': goal } : {}),
		...(constraints ? { 'design-constraints': constraints } : {})
	};
}

function briefOrConstraints(input: Row, bag: Row, keys: string[]): string | undefined {
	return textFrom(input, keys) ?? textFrom(bag, keys);
}

function briefBlock(input: Row, bag: Row) {
	const parts: string[] = [];
	const brief = briefOrConstraints(input, bag, ['user-brief', 'goal', 'brief']);
	const constraints = briefOrConstraints(input, bag, ['design-constraints', 'constraints']);
	if (brief) parts.push(`User brief (the requested design, follow it exactly):\n${brief}`);
	if (constraints) parts.push(`Design constraints (follow them exactly):\n${constraints}`);
	return parts.join('\n');
}

export const REDRAW_HINT =
	'Return JSON with exactly these fields: "revised-artboards" (an array of artboard objects for the layouts you redrew) and "revised-html" (ONE non-empty string containing one complete HTML document for the primary problem layout, starting with <!doctype html>). Never return "revised-html" as an object, an array, or an empty string. If the self-check report is clean and nothing needs redrawing, return "revised-artboards": [] and set "revised-html" to the unchanged desktop-html value from Facts.';

function isHtml(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0 && value.includes('<');
}

function problemDevice(report: Row | undefined): string | undefined {
	if (!report) return undefined;
	for (const issue of recordsOf(report.issues)) {
		const device = textValue(issue.device);
		if (device && (devices as readonly string[]).includes(device)) return device;
	}
	for (const board of recordsOf(report.artboards)) {
		const device = textValue(board.device);
		const status = (textValue(board.status) ?? '').toLowerCase();
		if (device && ['failed', 'failure', 'error'].includes(status)) return device;
	}
	return undefined;
}

function hasRowIssues(report: Row): boolean {
	if (recordsOf(report.issues).length > 0) return true;
	if (recordsOf(report['structural-problems']).length > 0) return true;
	return recordsOf(report.artboards).some((board) => recordsOf(board.issues).length > 0);
}

function reportClean(report: Row | undefined): boolean {
	if (!report) return false;
	if (report.passed === false || report.clean === false) return false;
	if (hasRowIssues(report)) return false;
	const status = textValue(report.status)?.toLowerCase();
	return status === 'clean' || report.passed === true || report.clean === true;
}

function htmlCandidate(raw: unknown, facts: Row): string | undefined {
	if (isHtml(raw)) return raw;
	if (Array.isArray(raw)) {
		for (const entry of raw) if (isHtml(entry)) return entry;
		return undefined;
	}
	const object = recordValue(raw);
	if (!object) return undefined;
	const preferred = [problemDevice(recordValue(facts['self-check-report'])), ...devices].filter(
		(device): device is string => device !== undefined
	);
	for (const device of preferred) if (isHtml(object[device])) return object[device];
	for (const entry of Object.values(object)) if (isHtml(entry)) return entry;
	return undefined;
}

function sourceRow(row: Row): Row {
	if (['revised-html', 'revisedHtml', 'revised_html'].some((key) => row[key] !== undefined))
		return row;
	return recordValue(row.output ?? row.result ?? row.data) ?? row;
}

function cleanPassThrough(facts: Row) {
	if (!reportClean(recordValue(facts['self-check-report']))) return undefined;
	return isHtml(facts['desktop-html']) ? facts['desktop-html'] : undefined;
}

/** Normalize a redraw model reply so `revised-html` is one HTML document string the built step accepts. */
export function normalizeRedrawReply(reply: unknown, facts: Row): unknown {
	const row = recordValue(reply);
	if (!row) return reply;
	const source = sourceRow(row);
	let candidate = htmlCandidate(
		source['revised-html'] ?? source.revisedHtml ?? source.revised_html,
		facts
	);
	let boards: unknown = source['revised-artboards'] ?? source.revisedArtboards;
	if (!candidate) {
		candidate = cleanPassThrough(facts);
		if (candidate && !Array.isArray(boards)) boards = [];
	}
	if (!candidate) return reply;
	return {
		...row,
		'revised-html': candidate,
		...(Array.isArray(boards) ? { 'revised-artboards': boards } : {})
	};
}

/** Save a validated draw/redraw HTML output into the run --out folder as soon as its step passes. */
export function saveDesignIntermediate(outDir: string, step: string, outputs: Row): boolean {
	const device = step.match(/^draw-(desktop|tablet|phone)-artboard$/)?.[1];
	let file: string | undefined;
	if (device) file = device + '.html';
	else if (step === 'redraw-problem-layouts') file = 'revised.html';
	if (!file) return false;
	const value = device ? outputs[device + '-html'] : outputs['revised-html'];
	if (!isHtml(value)) return false;
	mkdirSync(outDir, { recursive: true });
	writeFileSync(join(outDir, file), value);
	return true;
}

type ModelRequest = { prompt?: unknown; facts?: Row; [key: string]: unknown };

function withBriefFacts(facts: Row, input: Row, bag: Row) {
	const out = { ...facts };
	const brief =
		textValue(out['user-brief']) ?? briefOrConstraints(input, bag, ['user-brief', 'goal', 'brief']);
	const constraints =
		textValue(out['design-constraints']) ??
		briefOrConstraints(input, bag, ['design-constraints', 'constraints']);
	if (brief) out['user-brief'] = brief;
	if (constraints) out['design-constraints'] = constraints;
	return out;
}

function wrapModel(deps: Row, bag: Row, step: string, input: Row) {
	const model = deps.model;
	if (typeof model !== 'function') return deps;
	const call = model as (request: ModelRequest) => Promise<unknown>;
	const block = briefBlock(input, bag);
	const wrapped = async (request: ModelRequest) => {
		const facts = withBriefFacts(request.facts ?? {}, input, bag);
		const extra = [block, step === 'redraw-problem-layouts' ? REDRAW_HINT : ''].filter(Boolean);
		const prompt = [textValue(request.prompt) ?? '', ...extra].filter(Boolean).join('\n');
		const reply = await call({ ...request, prompt, facts });
		return step === 'redraw-problem-layouts' ? normalizeRedrawReply(reply, facts) : reply;
	};
	return { ...deps, model: wrapped };
}

function isDesignModelStep(step: string): boolean {
	return /^(draw-(desktop|tablet|phone)-artboard|ai-vision-review|redraw-problem-layouts)$/.test(
		step
	);
}

/**
 * Design-step wiring analogous to `wireStep`: every UIDesignFactory draw, vision and redraw
 * model call carries the user brief and design constraints, redraw replies are normalized to
 * the built step's contract, and validated HTML lands in --out immediately after its step.
 */
export function wireDesignStep(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	_options: FactoryRunOptions,
	step: string
) {
	return (loaded: FactoryLoadedStep) => {
		if (cfg.spec.name !== 'UIDesignFactory' || !isDesignModelStep(step)) return loaded;
		const execute = loaded.fn;
		loaded.fn = async (input, deps) => {
			const depsRow = recordValue(deps);
			const result = await execute(
				input,
				depsRow ? wrapModel(depsRow, ctx.bag, step, input) : deps
			);
			saveDesignIntermediate(cfg.outDir, step, recordValue(result) ?? {});
			return result;
		};
		return loaded;
	};
}
