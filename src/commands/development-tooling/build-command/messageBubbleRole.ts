// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';
import type { SharedPart } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';

const cardFrameRef = /^(?:content)?cardframe$/i;
const cardFrameTitle = /^card\s*frame$/i;
const messageBubbleEntry = /^(?:chat)?messagebubble$/i;
const chatBubbleHint =
	/\b(?:chat\s+message|message\s+bubble|conversation\s+message|message(?:'s)?\s+text\b[\s\S]{0,40}\btimestamp)\b/i;
const clockText = /^\d{1,2}:\d{2}(?:\s*[AP]M)?$/i;

function paintedTextNode(el: RenderedItem, elements: Elements): RenderedItem | undefined {
	const held = heldElements(elements, [el.id]);
	return held.find(
		(item) => item.painted && !controlKind(item) && Boolean(item.text.trim()) && item.tag !== 'time'
	);
}

function bubbleStyleOf(el: RenderedItem, elements: Elements): string {
	const style = paintedTextNode(el, elements)?.style;
	return style && style.length > 0 ? style : 'painted';
}

function hasBubbleStructure(el: RenderedItem, elements: Elements): boolean {
	if (controlKind(el) || el.opaque) return false;
	const held = heldElements(elements, [el.id]);
	if (held.some((item) => Boolean(controlKind(item)))) return false;
	const hasTime = held.some(
		(item) => item.tag === 'time' || (!item.painted && clockText.test(item.text.trim()))
	);
	return hasTime && Boolean(paintedTextNode(el, elements));
}

function siblingBubbles(el: RenderedItem, elements: Elements): RenderedItem[] {
	if (!el.parent || el.parent === '-') return [el];
	return elements.filter(
		(item) => item.parent === el.parent && hasBubbleStructure(item, elements)
	);
}

/** Pure: whether a shared component represents a chat message bubble rather than a generic card. */
export function isChatMessageBubble(
	part: { name?: string; description?: string },
	el: RenderedItem | undefined,
	elements: Elements
): boolean {
	if (!el || !hasBubbleStructure(el, elements)) return false;
	if (siblingBubbles(el, elements).length >= 2) return true;
	return chatBubbleHint.test(`${part.name ?? ''} ${part.description ?? ''}`);
}

function renameSharedPart(stages: PlanSections, review: Review, oldName: string, nextName: string) {
	const taken = new Set([
		...stages.main.sections.map((s) => s.name.toLowerCase()),
		...stages.shared.components.map((c) => c.name.toLowerCase()),
		...review.pictures.map((p) => p.name.toLowerCase())
	]);
	if (oldName === nextName || taken.has(nextName.toLowerCase())) return;
	for (const part of stages.shared.components) {
		if (part.name === oldName) part.name = nextName;
		part.usedBy = [...new Set(part.usedBy.map((u) => (u === oldName ? nextName : u)))];
	}
	for (const pic of review.pictures) if (pic.name === oldName) pic.name = nextName;
	for (const vis of review.visual) if (vis.name === oldName) vis.name = nextName;
}

function isOutgoingBubble(el: RenderedItem, parent: RenderedItem | undefined): boolean {
	if (!parent) return false;
	const leftGap = el.rect.x - parent.rect.x;
	const rightGap = parent.rect.x + parent.rect.width - (el.rect.x + el.rect.width);
	return leftGap > rightGap + 24;
}

function recordBubbleVariant(
	part: SharedPart,
	variant: { style: string; label: string; elementId: string }
) {
	const variants = (part.styleVariants ??= []);
	if (variants.some((v) => v.style === variant.style && v.label === variant.label)) return;
	variants.push({ ...variant, usedBy: [...part.usedBy] });
}

function attachBubbleVariants(
	part: SharedPart,
	primary: RenderedItem,
	elements: Elements,
	byId: Map<string, RenderedItem>
) {
	const siblings = siblingBubbles(primary, elements);
	if (siblings.length < 2) return;
	const parent = byId.get(primary.parent);
	const primaryStyle = bubbleStyleOf(primary, elements);
	const primaryOut = isOutgoingBubble(primary, parent);
	for (const sib of siblings) {
		if (sib.id === primary.id) continue;
		const style = bubbleStyleOf(sib, elements);
		const outgoing = isOutgoingBubble(sib, parent);
		if (outgoing === primaryOut && style === primaryStyle) continue;
		recordBubbleVariant(part, { style, label: outgoing ? 'outgoing' : 'incoming', elementId: sib.id });
	}
}

function applyBubbleRole(
	part: SharedPart,
	stages: PlanSections,
	review: Review,
	libHit: SharedLibraryEntry | undefined
) {
	if (!cardFrameRef.test(part.library) && !cardFrameTitle.test(part.name)) return;
	renameSharedPart(stages, review, part.name, 'Message bubble');
	part.decision = libHit ? 'reuse' : 'new';
	part.library = libHit ? libHit.name : '';
	if (!/\bbubble\b/i.test(part.description)) {
		part.description =
			'Chat message bubble showing one message and its timestamp, with incoming and outgoing variants.';
	}
}

/**
 * Pure: remaps chat message bubbles mistakenly planned as CardFrame to Message bubble
 * (matching MessageBubble if in the shared library, otherwise new) with incoming/outgoing variants.
 */
export function normalizeChatMessageBubbles(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	catalog: SharedLibraryEntry[]
): void {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const libHit = catalog.find(
		(entry) => entry.roles.includes('message-bubble') || messageBubbleEntry.test(entry.name)
	);
	for (const part of stages.shared.components) {
		const ids = vis.get(part.name) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		if (!el || !isChatMessageBubble(part, el, elements)) continue;
		applyBubbleRole(part, stages, review, libHit);
		attachBubbleVariants(part, el, elements, byId);
	}
}

/** Pure: self-check fault when a chat message bubble is planned as CardFrame. */
export function chatBubbleAsCardFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const byId = new Map(elements.map((e) => [e.id, e]));
	for (const part of plan.shared) {
		if (!cardFrameRef.test(part.designMatch ?? '') && !cardFrameTitle.test(part.name ?? ''))
			continue;
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		if (isChatMessageBubble(part, el, elements)) {
			return `Shared component "${part.name ?? part.image}" is a chat message bubble planned as CardFrame: use MessageBubble (with incoming/outgoing variants) instead of CardFrame.`;
		}
	}
	return undefined;
}
