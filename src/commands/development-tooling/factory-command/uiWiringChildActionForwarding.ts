import type { AST } from 'svelte/compiler';
import { canonicalComponentPath } from './uiWiringComposition';
import { reference } from './uiWiringSourceAst';
import { collectExprIdentifiers } from './uiWiringSourceScope';
import type { UiWiringPlan } from './uiWiringSource.types';

function expandWithHandlers(
	initial: Iterable<string>,
	localHandlers: ReadonlyMap<string, ReadonlySet<string>>
): Set<string> {
	const reached = new Set<string>();
	const stack = [...initial];
	while (stack.length) {
		const id = stack.pop()!;
		if (reached.has(id)) continue;
		reached.add(id);
		const called = localHandlers.get(id);
		if (called) {
			for (const next of called) {
				if (!reached.has(next)) stack.push(next);
			}
		}
	}
	return reached;
}

/** Record prop names passed to a specific child component, expanding local handlers to called props. */
export function recordChildForwardedProps(
	node: Record<string, unknown>,
	childPath: string,
	localHandlers: ReadonlyMap<string, ReadonlySet<string>>,
	byChildAttr: Map<string, Map<string, Set<string>>>
): void {
	const attrs = (node.attributes as AST.Attribute[] | undefined) ?? [];
	const attrMap = byChildAttr.get(childPath) ?? new Map<string, Set<string>>();
	for (const attr of attrs) {
		if (attr.type !== 'Attribute' || typeof attr.name !== 'string') continue;
		const ids = new Set<string>();
		const ref = reference(attr);
		if (ref) ids.add(ref);
		else if (attr.value && typeof attr.value === 'object') collectExprIdentifiers(attr.value, ids);
		const reached = expandWithHandlers(ids, localHandlers);
		if (!reached.size) continue;
		const slot = attrMap.get(attr.name) ?? new Set<string>();
		for (const id of reached) slot.add(id);
		attrMap.set(attr.name, slot);
	}
	if (attrMap.size) byChildAttr.set(childPath, attrMap);
}

/** True when prop is a planned action of a child part and is passed to that exact child (or via an imported child to a descendant). */
export function isForwardedChildActionProp(
	prop: string,
	currentPath: string,
	byChildAttr: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>,
	importedPaths: ReadonlySet<string>,
	bindings: UiWiringPlan['bindings'],
	descendantPaths?: ReadonlySet<string>
): boolean {
	for (const b of bindings) {
		if (b.kind !== 'action' || b.prop !== prop || b.component === currentPath) continue;
		const childPath = canonicalComponentPath(b.component);
		if (importedPaths.has(childPath)) {
			if (byChildAttr.get(childPath)?.get(prop)?.has(prop)) return true;
			continue;
		}
		if (descendantPaths?.has(childPath)) {
			for (const attrMap of byChildAttr.values()) {
				for (const passed of attrMap.values()) {
					if (passed.has(prop)) return true;
				}
			}
		}
	}
	return false;
}

/** Return the child component name if prop is a planned action of a child part (for clearer diagnostics). */
export function unforwardedChildActionOwner(
	prop: string,
	currentPath: string,
	bindings: UiWiringPlan['bindings']
): string | undefined {
	for (const b of bindings) {
		if (b.kind !== 'action' || b.prop !== prop || b.component === currentPath) continue;
		return (b.component.split('/').pop() ?? b.component).replace(/\.svelte$/, '');
	}
	return undefined;
}
