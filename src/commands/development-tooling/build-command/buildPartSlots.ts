// @harness-uid u_kw7hf3onif
import { designTree } from './buildDesignTree';
import { boxInside } from './buildLayoutSlot';
import type { DesignBox, PartFields, PartRowsInput, SlotPlace } from './buildPartRows.types';

const children = { prop: 'children', frame: true as const };

/** The prop a part is passed through: its plan name in camel case ("Add item entry": addItemEntry). */
export const slotProp = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? '').toUpperCase());

/**
 * Pure: where the design draws one part inside another that does not compose it. A part cropped
 * at several pieces of one parent holds those pieces and what lies between them. When one of
 * these, or several, is the whole crop of another part but not of all this part's pieces, and one
 * part composes both, this part cannot show the design by itself and its composer cannot place
 * the other part beside it: the place is a slot.
 */
export function partSlots(
	input: Pick<PartRowsInput, 'main' | 'shared' | 'visual' | 'elements'>
): SlotPlace[] {
	const plan = [...input.main, ...input.shared];
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const tree = designTree(input.elements);
	return plan.flatMap((host) => {
		const own = roots.get(host.name) ?? [];
		const between = tree.between(own);
		const open = new Set(own.length > 1 ? [...own, ...between] : between);
		if (!open.size) return [];
		return plan.flatMap((part) => {
			const pieces = roots.get(part.name) ?? [];
			const whole = own.every((id) => pieces.includes(id));
			const inside = !whole && pieces.length > 0 && pieces.every((id) => open.has(id));
			const composed = part.usedBy.includes(host.name) || host.usedBy.includes(part.name);
			const composers = part.usedBy.filter((name) => host.usedBy.includes(name));
			return inside && !composed && composers.length
				? [{ host: host.name, part: part.name, composers }]
				: [];
		});
	});
}

/**
 * Pure: each part's region: the design tree under its crop pieces and what the design draws
 * between them, less the parts it only leaves a slot for and less a layout's content slot.
 */
export function partRegions(input: Pick<PartRowsInput, 'main' | 'shared' | 'visual' | 'elements'>) {
	const tree = designTree(input.elements);
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const slots = partSlots(input);
	return (name: string) => {
		const pieces = roots.get(name) ?? [];
		const open = slots.filter((slot) => slot.host === name).map((slot) => slot.part);
		const left = new Set(open.flatMap((part) => roots.get(part) ?? []).flatMap(tree.under));
		const held = [...pieces, ...tree.between(pieces)].flatMap(tree.under);
		// What the design draws in a layout part's content slot is the page's, not the layout's.
		const slot = [...input.main, ...input.shared].find((part) => part.name === name)?.slot;
		const own = slot ? held.filter((element) => !boxInside(element.rect, slot)) : held;
		return own.filter((element) => !left.has(element));
	};
}

/** Pure: one part's share of the slots: the places it leaves open and the parts it passes on. */
export function slotFields(
	places: SlotPlace[],
	boxes: Map<string, DesignBox | undefined>,
	name: string
): PartFields {
	const slots = places.flatMap(({ host, part }) => {
		const box = boxes.get(part);
		return host === name && box ? [{ part, prop: slotProp(part), box }] : [];
	});
	const passes = places
		.filter((place) => place.composers.includes(name) && boxes.get(place.part))
		.map(({ host, part }) => ({ into: host, part, prop: slotProp(part) }));
	return { ...(slots.length ? { slots } : {}), ...(passes.length ? { passes } : {}) };
}

/**
 * Pure: the plan's frames, each with the parts built on it. A part several parts compose, cropped
 * at the whole of one of them, is their frame: what that crop shows is the composing part's content.
 */
export function partFrames(input: Pick<PartRowsInput, 'main' | 'shared' | 'visual'>) {
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const at = (name: string) => [...(roots.get(name) ?? [])].sort().join(' ');
	const frames = [...input.main, ...input.shared].filter((part) => {
		const users = part.usedBy.map(at);
		return at(part.name) !== '' && users.includes(at(part.name)) && new Set(users).size > 1;
	});
	return new Map(frames.map((part) => [part.name, part.usedBy]));
}

/**
 * Pure: a part's fields with its share of the frames added. A frame leaves its whole box open as
 * `children`; each part built on it passes everything it shows into it.
 */
export function frameFields(
	frames: Map<string, string[]>,
	boxes: Map<string, DesignBox | undefined>,
	name: string,
	fields: PartFields
): PartFields {
	const box = boxes.get(name);
	const users = frames.get(name);
	const open = users && box ? [{ part: users.join(', '), ...children, box }] : [];
	const built = [...frames].filter(([, on]) => on.includes(name));
	const into = built.map(([frame]) => ({ into: frame, part: name, ...children }));
	const slots = [...(fields.slots ?? []), ...open];
	const passes = [...(fields.passes ?? []), ...into];
	return { ...(slots.length ? { slots } : {}), ...(passes.length ? { passes } : {}) };
}
