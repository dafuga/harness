import { dirname, relative } from 'node:path';
import type { PlanShape } from './uiWiringPinPreflight.types';

function inferObjectTsType(nonNull: unknown[], depth: number, suffix: string): string {
	if (depth >= 4) return '{ id?: string; name?: string }' + suffix;
	const keyMap = new Map<string, unknown[]>();
	for (const obj of nonNull as Array<Record<string, unknown>>) {
		for (const [k, v] of Object.entries(obj)) {
			const arr = keyMap.get(k) ?? [];
			arr.push(v);
			keyMap.set(k, arr);
		}
	}
	if (!keyMap.size) return '{ id?: string }' + suffix;
	const fields = [...keyMap.entries()]
		.filter(([k]) => /^[A-Za-z_$][\w$]*$/.test(k))
		.map(([k, vals]) => {
			const optional = nonNull.some((o) => !(k in (o as Record<string, unknown>))) ? '?' : '';
			return `${k}${optional}: ${inferTsType(vals, depth + 1)}`;
		});
	return `{ ${fields.join('; ')} }` + suffix;
}

function inferArrayTsType(nonNull: unknown[], depth: number, suffix: string): string {
	const elems = nonNull.flatMap((v) => v as unknown[]);
	if (!elems.length) return 'Array<{ id?: string; name?: string; title?: string }>' + suffix;
	if (depth >= 4) return 'Array<string>' + suffix;
	return `Array<${inferTsType(elems, depth + 1)}>` + suffix;
}

function inferPrimitiveTsType(nonNull: unknown[]): string | undefined {
	if (nonNull.every((v) => typeof v === 'string')) return 'string';
	if (nonNull.every((v) => typeof v === 'number')) return 'number';
	if (nonNull.every((v) => typeof v === 'boolean')) return 'boolean';
	return undefined;
}

export function inferTsType(values: unknown[], depth = 0): string {
	const hasNull = values.some((v) => v === null);
	const nonNull = values.filter((v) => v !== null && v !== undefined);
	if (!nonNull.length) return hasNull ? 'string | null' : 'string';
	const suffix = hasNull ? ' | null' : '';
	const prim = inferPrimitiveTsType(nonNull);
	if (prim) return prim + suffix;
	if (nonNull.every((v) => Array.isArray(v))) return inferArrayTsType(nonNull, depth, suffix);
	if (nonNull.every((v) => typeof v === 'object' && !Array.isArray(v))) {
		return inferObjectTsType(nonNull, depth, suffix);
	}
	return 'string' + suffix;
}

export function designClasses(plan: PlanShape): string[] {
	const html = plan.design?.[0]?.html ?? '';
	const out: string[] = [];
	const seen = new Set<string>();
	for (const m of html.matchAll(/\bclass=["']([^"']+)["']/g)) {
		for (const cls of m[1].split(/\s+/).filter(Boolean)) {
			if (/^[A-Za-z_-][A-Za-z0-9_-]*$/.test(cls) && !seen.has(cls)) {
				seen.add(cls);
				out.push(cls);
			}
		}
		if (out.length >= 6) break;
	}
	return out;
}

export function relativeImport(fromPath: string, toPath: string): string {
	let rel = relative(dirname(fromPath), toPath).replace(/\\/g, '/');
	if (!rel.startsWith('.')) rel = './' + rel;
	return rel;
}

export function expandRouteHref(
	route: string,
	projectIdExpr: string,
	itemIdExpr: string,
	sampleRow?: Record<string, unknown>,
	rowAlias = 'row'
): string {
	if (!/:[A-Za-z]\w*/.test(route)) return `"${route}"`;
	let paramIdx = 0;
	const replaced = route.replace(/:([A-Za-z]\w*)/g, (_m, name: string) => {
		const isProjectParam = name === 'projectId' || (paramIdx === 0 && route.startsWith('/projects/:'));
		paramIdx += 1;
		const rowField = !isProjectParam && sampleRow && name in sampleRow ? `${rowAlias}.${name}` : undefined;
		const expr = isProjectParam ? projectIdExpr : (rowField ?? itemIdExpr);
		return `\${encodeURIComponent(${expr})}`;
	});
	return `{\`${replaced}\`}`;
}

export function isArrayFixture(values: unknown[]): boolean {
	return values.some((v) => Array.isArray(v));
}

export function isObjectFixture(values: unknown[]): boolean {
	return values.some((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}

export function firstArrayRecord(values: unknown[]): Record<string, unknown> | undefined {
	for (const v of values) {
		if (!Array.isArray(v)) continue;
		const hit = v.find((x) => x && typeof x === 'object' && !Array.isArray(x));
		if (hit) return hit as Record<string, unknown>;
	}
	return undefined;
}

export function firstObjectRecord(values: unknown[]): Record<string, unknown> | undefined {
	for (const v of values) {
		if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
	}
	return undefined;
}

export function renderRecordFields(
	varName: string,
	rec: Record<string, unknown>,
	usesTimeLabel: { value: boolean }
): string {
	const lines: string[] = [];
	for (const [k, v] of Object.entries(rec)) {
		if (!/^[A-Za-z_$][\w$]*$/.test(k)) continue;
		if (typeof v === 'string' && /At$/.test(k)) {
			usesTimeLabel.value = true;
			lines.push(`<span>{${varName}.${k} ? timeLabel(${varName}.${k}) : ''}</span>`);
		} else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
			lines.push(`<span>{${varName}.${k}}</span>`);
		}
	}
	return lines.slice(0, 4).join('\n\t\t\t');
}
