// @harness-uid u_hostflow9p9
import type { DesignBox, DesignElement, MovedElement } from './buildPartRows.types';

/** Height (px) a box that holds no text may differ by when another computer lays it out. */
const boxRounding = 1;
/** Height (px) one line of text may differ by under another computer's fonts. */
const lineSlack = 3;
/** Height (px) one extra wrapped line of multi-word prose may add under wider cross-OS fonts. */
const wrapLineSlack = 28;
/** Horizontal slack (px) for a box or run under another computer's fonts. */
const sideSlack = 4;

const abs = Math.abs;
const sameBand = (a: DesignBox, b: DesignBox) => a.y < b.y + b.height && b.y < a.y + a.height;
const heightOf = ({ plan, now }: MovedElement) => (now ? abs(now.height - plan.height) : 0);
const isWrappable = (text: string) => {
	const trimmed = text.trim();
	return trimmed.length >= 25 && /\s/.test(trimmed);
};

/** A line of text (or wrapped prose block) that only grew/shrank by font metrics and kept its column. */
const isLine = (item: MovedElement, texts: Set<string>, wrappable: Set<string>) =>
	Boolean(item.now) &&
	texts.has(item.id) &&
	heightOf(item) <= (wrappable.has(item.id) ? wrapLineSlack : lineSlack) &&
	abs(item.now!.width - item.plan.width) <= Math.max(sideSlack, item.plan.width * 0.08);

const sideOf = ({ plan, now }: MovedElement) => (now ? abs(now.x - plan.x) : 0);
const widthOf = ({ plan, now }: MovedElement) => (now ? abs(now.width - plan.width) : 0);

/**
 * Pure: the moved elements that only followed text lines drawn a little taller or shorter by
 * another computer's fonts. Stacked lines add up: a row grows with its lines, a list with its
 * rows, a centred frame with all of them, and what lies below shifts by what came before it.
 * Each such element keeps its column; its height change is no more than the lines it holds
 * (1px for a box that holds none); its vertical shift is no more than the line growth above it
 * plus half the growth of its tree's root. A larger move, or one no line explains, refuses.
 */
export function flowDrift(plan: DesignElement[], moved: MovedElement[]): MovedElement[] {
	const texts = new Set(plan.filter(({ text }) => text.trim()).map(({ id }) => id));
	const wrappable = new Set(plan.filter(({ text }) => isWrappable(text)).map(({ id }) => id));
	const lines = moved.filter((item) => isLine(item, texts, wrappable));
	const parents = new Map(plan.map(({ id, parent }) => [id, parent]));
	const inside = (id: string, ancestor: string): boolean =>
		id === ancestor || (parents.has(id) && inside(parents.get(id)!, ancestor));
	const rootOf = (id: string): string =>
		parents.has(parents.get(id) ?? '') ? rootOf(parents.get(id)!) : id;
	const grown = (within: MovedElement[], of = heightOf) =>
		within.reduce((sum, item) => sum + of(item), 0);
	const rootItems = new Map(moved.map((item) => [item.id, item]));
	const sizeOk = (item: MovedElement) => {
		const isText = texts.has(item.id);
		const mine = lines.filter(({ id }) => inside(id, item.id));
		// A line may shift sideways by no more than the lines on its row drew wider or narrower.
		const band = lines.filter(({ plan: other }) => sameBand(item.plan, other));
		if (isText) return isLine(item, texts, wrappable) && sideOf(item) <= grown(band, widthOf);
		// A box that holds text is as wide as its lines drew, and as tall as they made it.
		return (
			sideOf(item) <= Math.max(0, ...mine.map(sideOf)) &&
			widthOf(item) <= Math.max(0, ...mine.map(widthOf)) &&
			heightOf(item) <= Math.max(grown(mine), boxRounding)
		);
	};
	return moved.filter((item) => {
		if (!item.now || !sizeOk(item)) return false;
		const root = rootItems.get(rootOf(item.id));
		const rootGrowth = root ? heightOf(root) : 0;
		const rootLines = root ? grown(lines.filter(({ id }) => inside(id, root.id))) : 0;
		if (rootGrowth > Math.max(boxRounding, rootLines)) return false;
		const above = grown(lines.filter(({ plan: line }) => line.y < item.plan.y));
		return abs(item.now.y - item.plan.y) <= above + Math.ceil(rootGrowth / 2) + boxRounding;
	});
}
