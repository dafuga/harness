// @harness-uid u_kw7hf3onif
import type { DesignElement } from './buildPartRows.types';

const tagRoles: Record<string, string> = {
	a: 'link',
	button: 'button',
	input: 'textbox',
	select: 'combobox',
	textarea: 'textbox'
};

/** The control an element is to a person: its role, or the one its tag gives it; '' for none. */
export const elementRole = (element: DesignElement) => element.role || tagRoles[element.tag] || '';

/**
 * Pure: the design tree by id: everything under an element, whether an element sits inside a set,
 * and the siblings the design draws between the first and last piece of a crop.
 */
export function designTree(elements: DesignElement[]) {
	const byId = new Map(elements.map((element) => [element.id, element]));
	const children = new Map<string, DesignElement[]>();
	for (const element of elements)
		children.set(element.parent, [...(children.get(element.parent) ?? []), element]);
	const under = (id: string): DesignElement[] => {
		const root = byId.get(id);
		return root ? [root, ...(children.get(id) ?? []).flatMap((child) => under(child.id))] : [];
	};
	const inside = (ids: Set<string>, id: string): boolean =>
		ids.has(id) || (byId.has(id) && inside(ids, byId.get(id)!.parent));
	const between = (pieces: string[]) => {
		const parents = new Set(pieces.map((id) => byId.get(id)?.parent));
		const [parent] = parents;
		if (pieces.length < 2 || parents.size !== 1 || parent === undefined) return [];
		const siblings = children.get(parent) ?? [];
		const at = pieces.map((id) => siblings.findIndex((element) => element.id === id));
		return siblings.slice(Math.min(...at) + 1, Math.max(...at)).map((element) => element.id);
	};
	return { byId, under, inside, between };
}
