import { placeAt, StandInPathError } from './standInRuntime';
import type { ShadowVerdict } from './shadowTypes';
import type {
	BuiltProp,
	ModuleStandIn,
	Placed,
	StandInFunction,
	StandInHow
} from './standIns.types';

/**
 * Stand-in data that cannot be used exactly. `field` names the row field. Data the tester cannot
 * express is `not-expressible`; a row that names the wrong file or export is a `contract-defect`.
 */
export class StandInGap extends Error {
	constructor(
		readonly field: string,
		readonly detail: string,
		readonly verdict: ShadowVerdict = 'not-expressible'
	) {
		super(`${field}: ${detail}`);
		this.name = 'StandInGap';
	}
}

const HOWS: StandInHow[] = ['returns', 'resolves', 'rejects', 'pending'];
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/;

function isPlain(value: unknown): value is Placed {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, field: string, keys: string[]): Placed {
	if (!isPlain(value)) throw new StandInGap(field, 'must be an object.');
	const extra = Object.keys(value).filter((key) => !keys.includes(key));
	if (extra.length) throw new StandInGap(field, `unsupported key(s) ${extra.join(', ')}.`);
	return value;
}

function list(value: unknown, field: string): unknown[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) throw new StandInGap(field, 'must be an array.');
	return value;
}

function text(value: unknown, field: string): string {
	if (typeof value !== 'string' || !value)
		throw new StandInGap(field, 'must be a non-empty string.');
	return value;
}

/** Places a marker at `path` in a scratch copy, so the path rules are the ones the run applies. */
function claim(scratch: Placed, path: string, field: string, builtPaths: string[] = []): void {
	try {
		placeAt(scratch, path, () => undefined, builtPaths);
	} catch (err) {
		if (err instanceof StandInPathError) throw new StandInGap(field, `${path} ${err.detail}`);
		throw err;
	}
}

function nestedFunctions(raw: Placed, how: StandInHow, field: string): StandInFunction[] {
	const given = list(raw.functions, `${field}.functions`);
	if (!given.length) return [];
	if (how !== 'returns' && how !== 'resolves') {
		throw new StandInGap(`${field}.functions`, `${how} takes no nested functions.`);
	}
	if (!isPlain(raw.value)) {
		throw new StandInGap(`${field}.functions`, 'need an object value to be placed on.');
	}
	return parseFunctions(given, `${field}.functions`, raw.value);
}

function parseFunction(value: unknown, field: string): StandInFunction {
	const raw = record(value, field, ['path', 'how', 'value', 'functions']);
	const path = text(raw.path, `${field}.path`);
	const how = raw.how as StandInHow;
	if (!HOWS.includes(how)) {
		throw new StandInGap(`${field}.how`, `unsupported ${JSON.stringify(raw.how)}.`);
	}
	if (how === 'pending' && raw.value !== undefined && raw.value !== null) {
		throw new StandInGap(`${field}.value`, 'pending takes no value.');
	}
	if (how === 'rejects' && typeof raw.value !== 'string') {
		throw new StandInGap(`${field}.value`, 'rejects needs the error message as a string.');
	}
	const functions = nestedFunctions(raw, how, field);
	return {
		path,
		how,
		...(how !== 'pending' && raw.value !== undefined ? { value: raw.value } : {}),
		...(functions.length ? { functions } : {})
	};
}

/**
 * Validates a `functions` list against the value it will be placed on. A path below a built
 * value is only checked for repeats here; the run checks it against the real value.
 */
export function parseFunctions(
	raw: unknown,
	field: string,
	target: Placed,
	builtPaths: string[] = []
): StandInFunction[] {
	const scratch = structuredClone(target);
	for (const built of builtPaths) placeAt(scratch, built, {});
	const seen = new Set<string>();
	return list(raw, field).map((value, i) => {
		const spec = parseFunction(value, `${field}[${i}]`);
		const at = `${field}[${i}].path`;
		if (seen.has(spec.path)) throw new StandInGap(at, `${spec.path} is given twice.`);
		seen.add(spec.path);
		if (!builtPaths.some((built) => spec.path.startsWith(`${built}.`))) {
			claim(scratch, spec.path, at);
		}
		return spec;
	});
}

export function parseBuilds(raw: unknown, field: string, props: Placed): BuiltProp[] {
	const scratch = structuredClone(props);
	const seen = new Set<string>();
	return list(raw, field).map((value, i) => {
		const at = `${field}[${i}]`;
		const build = record(value, at, ['path', 'file', 'export', 'args', 'assign']);
		const path = text(build.path, `${at}.path`);
		if (seen.has(path)) throw new StandInGap(`${at}.path`, `${path} is given twice.`);
		seen.add(path);
		claim(scratch, path, `${at}.path`);
		const assign = build.assign ?? {};
		if (!isPlain(assign)) throw new StandInGap(`${at}.assign`, 'must be an object.');
		return {
			path,
			file: text(build.file, `${at}.file`),
			export: text(build.export, `${at}.export`),
			args: list(build.args, `${at}.args`),
			assign
		};
	});
}

function parseModule(value: unknown, field: string): ModuleStandIn {
	const raw = record(value, field, ['file', 'exports', 'functions']);
	const file = text(raw.file, `${field}.file`);
	const exports = raw.exports ?? {};
	if (!isPlain(exports)) throw new StandInGap(`${field}.exports`, 'must be an object.');
	list(raw.functions, `${field}.functions`).forEach((fn, i) => {
		const name = isPlain(fn) ? fn.path : undefined;
		if (typeof name === 'string' && Object.hasOwn(exports, name)) {
			throw new StandInGap(`${field}.functions[${i}].path`, `export ${name} is named twice.`);
		}
	});
	const functions = parseFunctions(raw.functions, `${field}.functions`, exports);
	const names = [...Object.keys(exports), ...functions.map((fn) => fn.path.split('.')[0])];
	if (!names.length) throw new StandInGap(field, 'has no exports.');
	const bad = names.find((name) => !EXPORT_NAME.test(name));
	if (bad !== undefined) throw new StandInGap(field, `${bad} is not a valid export name.`);
	return { file, exports, functions };
}

/** Validates a `modules` list: shape, one entry per file, unique and non-empty exports. */
export function parseModules(raw: unknown, field: string): ModuleStandIn[] {
	const seen = new Set<string>();
	return list(raw, field).map((value, i) => {
		const module = parseModule(value, `${field}[${i}]`);
		if (seen.has(module.file)) {
			throw new StandInGap(`${field}[${i}].file`, `${module.file} is given twice.`);
		}
		seen.add(module.file);
		return module;
	});
}
