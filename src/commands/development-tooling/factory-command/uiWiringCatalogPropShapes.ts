import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

type WiringPlan = z.infer<typeof wiring>;

type PropShapeSpec = {
	typeName: string;
	isArray: boolean;
	requiredFields: string[];
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	Boolean(v && typeof v === 'object' && !Array.isArray(v));

function splitTopLevel(src: string, sep: '|' | ';' | '\n'): string[] {
	const out: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < src.length; i += 1) {
		const ch = src[i];
		if (ch === '{' || ch === '(' || ch === '[' || ch === '<') depth += 1;
		else if (ch === '}' || ch === ')' || ch === ']' || ch === '>') depth = Math.max(0, depth - 1);
		else if (depth === 0 && ch === sep) {
			out.push(src.slice(start, i));
			start = i + 1;
		}
	}
	out.push(src.slice(start));
	return out.map((s) => s.trim()).filter(Boolean);
}

function extractBraceBlock(src: string, openIdx: number): string | null {
	let depth = 0;
	for (let i = openIdx; i < src.length; i += 1) {
		if (src[i] === '{') depth += 1;
		else if (src[i] === '}') {
			depth -= 1;
			if (depth === 0) return src.slice(openIdx + 1, i);
		}
	}
	return null;
}

function requiredFieldsFromObjectLiteral(body: string): string[] {
	const fields: string[] = [];
	const cleaned = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
	for (const line of cleaned.split(/[;\n]/)) {
		const m = /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:/.exec(line);
		if (m && !m[2]) fields.push(m[1]);
	}
	return [...new Set(fields)];
}

function extractTypeRequiredFields(typesSource: string, typeName: string): string[] | null {
	const ifaceRe = new RegExp(`(?:export\\s+)?interface\\s+${typeName}\\b[^{]*\\{`);
	const im = ifaceRe.exec(typesSource);
	if (im) {
		const body = extractBraceBlock(typesSource, im.index + im[0].length - 1);
		return body ? requiredFieldsFromObjectLiteral(body) : null;
	}
	const typeRe = new RegExp(`(?:export\\s+)?type\\s+${typeName}\\s*=`);
	const tm = typeRe.exec(typesSource);
	if (!tm) return null;
	const rest = typesSource.slice(tm.index + tm[0].length);
	const endIdx = rest.search(/\nexport\s+(?:type|interface)\b/);
	const rhs = (endIdx >= 0 ? rest.slice(0, endIdx) : rest).trim();
	const branches = splitTopLevel(rhs, '|');
	const branchFields: string[][] = [];
	for (const branch of branches) {
		const open = branch.indexOf('{');
		if (open < 0) return null;
		const body = extractBraceBlock(branch, open);
		if (!body) return null;
		branchFields.push(requiredFieldsFromObjectLiteral(body));
	}
	if (!branchFields.length) return null;
	// Intersection of required fields across all union branches (e.g. ExplorerGalleryItem -> id, state, stateTitle, device, missing, note).
	return branchFields[0].filter((f) => branchFields.every((b) => b.includes(f)));
}

function resolveCatalogPropSpec(root: string, componentPath: string, propName: string): PropShapeSpec | null {
	const fullPath = join(root, componentPath);
	if (!existsSync(fullPath)) return null;
	let svelteSrc: string;
	try {
		svelteSrc = readFileSync(fullPath, 'utf8');
	} catch {
		return null;
	}
	const scriptMatch = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(svelteSrc);
	if (!scriptMatch) return null;
	const script = scriptMatch[1];
	const propsTypeMatch = /:\s*([A-Za-z_$][\w$]*)\s*=\s*\$props\(\)/.exec(script);
	if (!propsTypeMatch) return null;
	const propsTypeName = propsTypeMatch[1];

	let typesSource = script;
	const importRe = new RegExp(
		`import\\s+type\\s*\\{[^}]*\\b${propsTypeName}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`
	);
	const imp = importRe.exec(script);
	if (imp) {
		const base = join(dirname(fullPath), imp[1]);
		const candidates = [base, `${base}.ts`, join(base, 'index.ts')];
		const found = candidates.find((c) => existsSync(c));
		if (found) typesSource += '\n' + readFileSync(found, 'utf8');
	}

	const propsIfaceRe = new RegExp(`(?:export\\s+)?interface\\s+${propsTypeName}\\b[^{]*\\{`);
	const pm = propsIfaceRe.exec(typesSource);
	if (!pm) return null;
	const propsBody = extractBraceBlock(typesSource, pm.index + pm[0].length - 1);
	if (!propsBody) return null;
	const propLineRe = new RegExp(`(?:^|[;\\n])\\s*(?:readonly\\s+)?${propName}\\??\\s*:\\s*([^;\\n]+)`);
	const propMatch = propLineRe.exec(propsBody);
	if (!propMatch) return null;
	const rawType = propMatch[1].trim();
	const arrMatch =
		/^(?:readonly\s+)?([A-Za-z_$][\w$]*)\[\]$/.exec(rawType) ??
		/^(?:ReadonlyArray|Array)<\s*([A-Za-z_$][\w$]*)\s*>$/.exec(rawType);
	const isArray = Boolean(arrMatch);
	const elemTypeName = arrMatch ? arrMatch[1] : /^[A-Za-z_$][\w$]*$/.exec(rawType)?.[1];
	if (!elemTypeName || /^(?:string|number|boolean|unknown|any|null|undefined)$/.test(elemTypeName)) return null;
	const requiredFields = extractTypeRequiredFields(typesSource, elemTypeName);
	if (!requiredFields || !requiredFields.length) return null;
	return { typeName: elemTypeName, isArray, requiredFields };
}

function missingFieldsOnValue(value: unknown, spec: PropShapeSpec): string[] {
	if (spec.isArray) {
		if (!Array.isArray(value)) return [`array of ${spec.typeName}`];
		const firstObj = value.find(isPlainObject);
		if (!firstObj) return [];
		return spec.requiredFields.filter((f) => !(f in firstObj));
	}
	if (!isPlainObject(value)) return [spec.typeName];
	return spec.requiredFields.filter((f) => !(f in value));
}

function findNestedArrays(obj: unknown, prefix = '', depth = 0): Array<{ path: string; items: unknown[] }> {
	if (depth > 3 || !isPlainObject(obj)) return [];
	const out: Array<{ path: string; items: unknown[] }> = [];
	for (const [k, v] of Object.entries(obj)) {
		const nextPath = prefix ? `${prefix}.${k}` : k;
		if (Array.isArray(v) && v.some(isPlainObject)) out.push({ path: nextPath, items: v });
		else if (isPlainObject(v)) out.push(...findNestedArrays(v, nextPath, depth + 1));
	}
	return out;
}

const PREVIEW_ARRAY_KEY_RE = /(?:^|\.)(?:previews|screenshots|captures|gallery|design|items)$/i;

/** Refuse plan fixtures whose catalog-component prop data (or page-passed array) does not satisfy the component's props type. */
export function catalogFixturePropShapeIssues(
	root: string,
	plan: Pick<WiringPlan, 'bindings' | 'states'> & { target?: string }
): string[] {
	const issues: string[] = [];
	const pageBinding = plan.bindings.find(
		(b) => b.kind === 'field' && (b.component.includes('/pages/') || /Page\.svelte$/.test(b.component))
	);
	const pagePath = pageBinding?.component;
	for (const binding of plan.bindings) {
		if (binding.kind !== 'field' || binding.component === pagePath) continue;
		const spec = resolveCatalogPropSpec(root, binding.component, binding.prop);
		if (!spec) continue;
		const compTarget = `${binding.component}.${binding.prop}`;
		const sharedPageField = pagePath
			? plan.bindings.find(
					(b) =>
						b.kind === 'field' &&
						b.component === pagePath &&
						b.factory === binding.factory &&
						b.step === binding.step &&
						b.port === binding.port
				)
			: undefined;

		for (const state of plan.states) {
			if (!('fixtureProps' in state) || !state.fixtureProps) continue;
			const directVal = state.fixtureProps[binding.component]?.[binding.prop];
			if (directVal !== undefined && directVal !== null) {
				const missing = missingFieldsOnValue(directVal, spec);
				if (missing.length) {
					issues.push(
						`State "${state.name}" fixtureProps "${compTarget}" does not satisfy ${spec.typeName} (missing required fields: ${missing.join(', ')})`
					);
				}
			}
			if (sharedPageField && pagePath && spec.isArray) {
				const pageVal = state.fixtureProps[pagePath]?.[sharedPageField.prop];
				if (!isPlainObject(pageVal)) continue;
				const nested = findNestedArrays(pageVal).filter((n) => PREVIEW_ARRAY_KEY_RE.test(n.path));
				if (!nested.length) continue;
				const anyValid = nested.some((n) => missingFieldsOnValue(n.items, spec).length === 0);
				if (!anyValid) {
					const first = nested[0];
					const missing = missingFieldsOnValue(first.items, spec);
					issues.push(
						`State "${state.name}" page fixture "${pagePath}.${sharedPageField.prop}.${first.path}" cannot be passed to catalog component "${compTarget}" (${spec.typeName}): missing required fields (${missing.join(', ')})`
					);
				}
			}
		}
	}
	return issues;
}

function readDottedPath(rootObj: Record<string, unknown>, expr: string): unknown {
	const cleaned = expr
		.trim()
		.replace(/\s*(?:\?\?|\|\|)\s*(?:\[\]|\{\}|null|undefined|''|"")\s*$/, '')
		.replace(/\?\./g, '.');
	if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(cleaned)) return undefined;
	let cur: unknown = rootObj;
	for (const part of cleaned.split('.')) {
		if (!isPlainObject(cur) || !(part in cur)) return undefined;
		cur = cur[part];
	}
	return cur;
}

/** Refuse generated Svelte pages that pass a raw page fixture path into a catalog component whose props type it does not satisfy. */
export function catalogPassedPropIssues(
	root: string,
	plan: Pick<WiringPlan, 'bindings' | 'states'>,
	files: ReadonlyArray<{ path: string; content: string }>
): string[] {
	const issues: string[] = [];
	const catalogByName = new Map<string, Array<{ component: string; prop: string; spec: PropShapeSpec }>>();
	for (const binding of plan.bindings) {
		if (binding.kind !== 'field') continue;
		const spec = resolveCatalogPropSpec(root, binding.component, binding.prop);
		if (!spec) continue;
		const compName = basename(binding.component, '.svelte');
		const list = catalogByName.get(compName) ?? [];
		if (!list.some((x) => x.prop === binding.prop)) {
			list.push({ component: binding.component, prop: binding.prop, spec });
		}
		catalogByName.set(compName, list);
	}
	if (!catalogByName.size) return issues;

	const popState =
		plan.states.find((s) => s.name === 'populated' && 'fixtureProps' in s && s.fixtureProps) ??
		plan.states.find((s) => 'fixtureProps' in s && s.fixtureProps);
	if (!popState || !('fixtureProps' in popState) || !popState.fixtureProps) return issues;

	for (const file of files) {
		const pageFixtures = popState.fixtureProps[file.path];
		if (!isPlainObject(pageFixtures)) continue;
		for (const [compName, entries] of catalogByName) {
			const tagRe = new RegExp(`<${compName}\\b([^>]*)>`, 'g');
			for (const tagMatch of file.content.matchAll(tagRe)) {
				const attrs = tagMatch[1];
				for (const { prop, spec } of entries) {
					const attrRe = new RegExp(`\\b${prop}\\s*=\\s*\\{([^}]+)\\}`);
					const am = attrRe.exec(attrs);
					if (!am) continue;
					const resolved = readDottedPath(pageFixtures, am[1]);
					if (resolved === undefined) continue;
					const missing = missingFieldsOnValue(resolved, spec);
					if (missing.length) {
						issues.push(
							`${file.path}: <${compName} ${prop}={${am[1].trim()}}> passes fixture data incompatible with ${spec.typeName} (missing required fields: ${missing.join(', ')})`
						);
					}
				}
			}
		}
	}
	return issues;
}
