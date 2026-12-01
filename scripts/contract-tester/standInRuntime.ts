// Runs in three places: the tester (validation), the SSR worker and, through Vite, the generated
// stand-in modules in the server render and in the browser. Keep it free of runtime imports.
import type { ModuleStandIn, Placed, StandInFunction } from './standIns.types';

/** A stand-in path that cannot be placed exactly; the message starts with the path. */
export class StandInPathError extends Error {
	constructor(
		readonly path: string,
		readonly detail: string
	) {
		super(`${path}: ${detail}`);
		this.name = 'StandInPathError';
	}
}

const MISSING = Symbol('missing');

function isPlain(value: unknown): value is Placed {
	if (typeof value !== 'object' || value === null) return false;
	const proto: unknown = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function isObjectLike(value: unknown): value is Placed {
	return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function member(owner: Placed, key: string, built: boolean): unknown {
	const has = built ? key in owner : Object.hasOwn(owner, key);
	return has ? owner[key] : MISSING;
}

function setMember(owner: Placed, key: string, value: unknown, path: string): void {
	try {
		owner[key] = value;
	} catch (err) {
		throw new StandInPathError(path, `cannot be set (${(err as Error).message}).`);
	}
	if (owner[key] !== value)
		throw new StandInPathError(path, 'cannot be set (the value ignores it).');
}

/**
 * Sets `value` at a dotted path. Every parent must already be a plain object and the last name
 * must be free. Below a path listed in `builtPaths` (a value made by real code) parents only need
 * to be objects and an existing member may be replaced.
 */
export function placeAt(root: Placed, path: string, value: unknown, builtPaths: string[] = []) {
	const keys = path.split('.');
	if (keys.some((key) => key === '' || key === '__proto__')) {
		throw new StandInPathError(path, 'is not a dotted path of names.');
	}
	const { owner, built } = parentOf(root, path, builtPaths);
	const last = keys[keys.length - 1];
	if (!built && Object.hasOwn(owner, last)) {
		throw new StandInPathError(path, 'already holds a value.');
	}
	setMember(owner, last, value, path);
}

/** Walks to the object that holds the last name of `path`; `built` says it is below a built value. */
function parentOf(root: Placed, path: string, builtPaths: string[]) {
	let owner = root;
	let built = false;
	let at = '';
	for (const key of path.split('.').slice(0, -1)) {
		at = at ? `${at}.${key}` : key;
		const next = member(owner, key, built);
		built ||= builtPaths.includes(at);
		if (next === MISSING) throw new StandInPathError(path, `parent ${at} is missing.`);
		if (built ? !isObjectLike(next) : !isPlain(next)) {
			throw new StandInPathError(path, `parent ${at} is not ${built ? 'an' : 'a plain'} object.`);
		}
		owner = next as Placed;
	}
	return { owner, built };
}

function freshValue(spec: StandInFunction): unknown {
	const value = spec.value === undefined ? undefined : structuredClone(spec.value);
	if (spec.functions?.length) placeStandIns(value as Placed, spec.functions);
	return value;
}

/** The function a stand-in describes. Every call gets its own copy of `value`. */
export function makeStandIn(spec: StandInFunction): (...args: unknown[]) => unknown {
	if (spec.how === 'returns') return () => freshValue(spec);
	if (spec.how === 'resolves') return () => Promise.resolve(freshValue(spec));
	if (spec.how === 'rejects') return () => Promise.reject(new Error(String(spec.value)));
	if (spec.how === 'pending') return () => new Promise<never>(() => {});
	throw new StandInPathError(spec.path, `unsupported how ${JSON.stringify(spec.how)}.`);
}

export function placeStandIns(root: Placed, functions: StandInFunction[], builtPaths?: string[]) {
	for (const spec of functions) placeAt(root, spec.path, makeStandIn(spec), builtPaths);
}

/** The exports of a stand-in module: the listed constants plus the listed functions, nothing else. */
export function moduleExports(spec: Pick<ModuleStandIn, 'exports' | 'functions'>): Placed {
	const out = structuredClone(spec.exports);
	placeStandIns(out, spec.functions);
	return out;
}
