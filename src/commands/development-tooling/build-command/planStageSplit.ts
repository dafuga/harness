// @harness-uid u_kw7hf3onif
import { elementText } from './designCropCandidates';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import type { BoardDesign } from './designPlanStages.types';
import { collapseOpaqueElements } from './sharedPartFilters';
import type { ElementRegion } from './planStageSplit.types';

/** Explicit prompt and slice budgets keeping every Haiku max plan call small and well under 5 min. */
export const planSplitBudgets = {
	maxSingleStagePromptChars: 4_800,
	maxChunkPromptChars: 4_800,
	maxRegionElements: 32,
	maxRegionInventoryChars: 1_800,
	maxRepoModulesPerCall: 14,
	maxDataModulesPerMatchCall: 3,
	maxPartsPerElementCall: 3,
	maxVisionCropsSmall: 5,
	maxVisionCropsSplit: 2,
	maxVisionBatchPromptChars: 3_600,
	maxVisionBatchAreaPx: 1_100_000,
	maxVisionSmallCropAreaPx: 150_000,
	maxAlternateSummaryChars: 600
} as const;

const wrapperTags = new Set(['div', 'main', 'body', 'section']);

interface ElementTree {
	byId: Map<string, RenderedItem>;
	children: Map<string, RenderedItem[]>;
	roots: RenderedItem[];
}

function buildTree(elements: Elements): ElementTree {
	const byId = new Map(elements.map((el) => [el.id, el]));
	const children = new Map<string, RenderedItem[]>();
	const roots: RenderedItem[] = [];
	for (const el of elements) {
		if (!byId.has(el.parent)) {
			roots.push(el);
			continue;
		}
		const list = children.get(el.parent) ?? [];
		list.push(el);
		children.set(el.parent, list);
	}
	return { byId, children, roots };
}

function subtree(tree: ElementTree, start: RenderedItem): RenderedItem[] {
	const out: RenderedItem[] = [];
	const stack = [start];
	while (stack.length) {
		const cur = stack.pop()!;
		out.push(cur);
		const kids = tree.children.get(cur.id) ?? [];
		for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
	}
	return out;
}

function descendWrappers(tree: ElementTree) {
	const ancestors: RenderedItem[] = [];
	let nodes = tree.roots;
	while (nodes.length === 1 && wrapperTags.has(nodes[0].tag)) {
		const kids = tree.children.get(nodes[0].id) ?? [];
		if (!kids.length) break;
		ancestors.push(nodes[0]);
		nodes = kids;
	}
	return { ancestors, nodes };
}

interface RawSlice {
	label: string;
	ancestors: RenderedItem[];
	items: RenderedItem[];
}

function fitsRegion(ancestors: RenderedItem[], items: RenderedItem[]) {
	const combined = [...ancestors, ...items];
	return (
		combined.length <= planSplitBudgets.maxRegionElements &&
		elementText(combined).length <= planSplitBudgets.maxRegionInventoryChars
	);
}

function splitNode(tree: ElementTree, ancestors: RenderedItem[], node: RenderedItem): RawSlice[] {
	const sub = subtree(tree, node);
	const label = node.label || node.text || node.tag;
	if (fitsRegion(ancestors, sub)) return [{ label, ancestors, items: sub }];
	const kids = tree.children.get(node.id) ?? [];
	if (kids.length > 1) {
		const nextAnc = [...ancestors, node];
		return kids.flatMap((k) => splitNode(tree, nextAnc, k));
	}
	const step = Math.max(1, planSplitBudgets.maxRegionElements - ancestors.length);
	const chunks: RawSlice[] = [];
	for (let i = 0; i < sub.length; i += step)
		chunks.push({ label, ancestors, items: sub.slice(i, i + step) });
	return chunks;
}

function uniqueElements(els: RenderedItem[]) {
	const seen = new Set<string>();
	return els.filter((e) => !seen.has(e.id) && Boolean(seen.add(e.id)));
}

function packSlices(slices: RawSlice[]): ElementRegion[] {
	const packed: { label: string; elements: RenderedItem[] }[] = [];
	for (const slice of slices) {
		const prev = packed.at(-1);
		const own = uniqueElements([...slice.ancestors, ...slice.items]);
		if (prev) {
			const merged = uniqueElements([...prev.elements, ...own]);
			if (fitsRegion([], merged)) {
				prev.elements = merged;
				continue;
			}
		}
		packed.push({ label: slice.label, elements: own });
	}
	return packed.map((p, index) => ({
		index,
		label: p.label,
		elements: p.elements,
		inventory: elementText(p.elements)
	}));
}

/** Deterministically partitions a page's rendered elements into bounded structural region slices. */
export function partitionElementRegions(elements: Elements): ElementRegion[] {
	const clean = collapseOpaqueElements(elements);
	if (!clean.length) return [{ index: 0, label: 'page', elements: [], inventory: elementText([]) }];
	const tree = buildTree(clean);
	if (fitsRegion([], clean))
		return [{ index: 0, label: 'page', elements: clean, inventory: elementText(clean) }];
	const { ancestors, nodes } = descendWrappers(tree);
	const slices = nodes.flatMap((node) => splitNode(tree, ancestors, node));
	return packSlices(slices);
}

/** One-line summary of top-level landmarks so each per-region call sees overall page structure. */
export function pageOutline(elements: Elements): string {
	const clean = collapseOpaqueElements(elements);
	const tree = buildTree(clean);
	const { nodes } = descendWrappers(tree);
	const parts = nodes.map((n) => {
		const kids = tree.children.get(n.id) ?? [];
		const desc = n.label || n.text;
		const repeated = kids.length > 1 ? ` (${kids.length} ${kids[0].tag} items)` : '';
		return `${n.tag}${desc ? ` "${desc.slice(0, 40)}"` : ''}${repeated}`;
	});
	return parts.join('; ').slice(0, 320);
}

/** Concise alternate-board summary bounded to maxAlternateSummaryChars (never raw full alternate DOMs). */
export function compactAlternates(boards: BoardDesign[]): string {
	if (boards.length <= 1) return '';
	const summaries = boards.slice(1).map((b) => {
		const notable = collapseOpaqueElements(b.elements)
			.filter((e) => /^(h[1-6]|button|a|nav|header|section|p)$/.test(e.tag) && (e.label || e.text))
			.map((e) => `${e.tag}:${(e.label || e.text).slice(0, 36)}`);
		const unique = [...new Set(notable)].slice(0, 12);
		return `${b.picture.name}: ${unique.join(', ')}`;
	});
	return summaries.join(' | ').slice(0, planSplitBudgets.maxAlternateSummaryChars);
}
