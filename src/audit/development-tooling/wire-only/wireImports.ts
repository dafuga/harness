// @harness-uid u_aer3gdg2g2
import { posix } from 'node:path';
import type { AST } from 'svelte/compiler';
import type { WireTarget } from './auditWireOnly.types';

/** Read static bindings for composition and reject alternate ways of loading a dependency. */
export function wireImports(target: WireTarget, script: AST.Script | null) {
	const names = new Set<string>();
	if (!script) return { names, rejected: [] };
	const rejected = dependencyLoads(script.content);
	const origin = posix.dirname(target.target);
	const allowed = new Set(
		target.catalog.map((unit) => unit.import || relativeSpecifier(origin, unit.source))
	);
	for (const node of script.content.body) {
		if (node.type === 'ImportDeclaration') {
			const specifier = String(node.source.value);
			const binding = node.specifiers.find((entry) => entry.type === 'ImportDefaultSpecifier');
			if (allowed.has(specifier) && binding) names.add(binding.local.name);
			else rejected.push(specifier);
		} else if ('source' in node && node.source) {
			rejected.push(String(node.source.value));
		}
	}
	return { names, rejected };
}

const loadExpression = new Map([
	['ImportExpression', 'import()'],
	['TSImportEqualsDeclaration', 'import ='],
	['MetaProperty', 'import.meta']
]);

function relativeSpecifier(from: string, source: string): string {
	const path = posix.relative(from, source);
	return path.startsWith('../') ? path : './' + path;
}

/** Find non-static loads, including loads inside expressions the markup walker skips. */
export function dependencyLoads(node: AST.Fragment | AST.Script['content'] | undefined): string[] {
	const loads: string[] = [];
	function visit(value: unknown): void {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			value.forEach(visit);
			return;
		}
		const entry = value as Record<string, unknown>;
		const load = loadExpression.get(String(entry.type));
		if (load) loads.push(load);
		if (entry.type === 'Identifier' && entry.name === 'require') loads.push('require');
		for (const [name, child] of Object.entries(entry)) {
			if (!['parent', 'metadata', 'loc'].includes(name)) visit(child);
		}
	}
	visit(node);
	return loads;
}
