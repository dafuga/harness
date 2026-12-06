// @harness-uid u_kw7hf3onif
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { isChatMessageBubble } from './messageBubbleRole';
import { controlKind, heldElements } from './oversizedParts';
import { isSegmentedControlTrack } from './segmentedControlRole';
import type { SharedPrimitiveRole } from './sharedLibraryCatalog.types';

const simpleControlRoles: Partial<Record<string, SharedPrimitiveRole>> = {
	input: 'text-input',
	select: 'select-field',
	meter: 'progress-bar'
};

function visibleTextOf(elements: Elements, el: RenderedItem): string {
	return heldElements(elements, [el.id])
		.map((item) => item.text.trim())
		.filter(Boolean)
		.join(' ');
}

function buttonRole(elements: Elements, el: RenderedItem): SharedPrimitiveRole {
	const held = heldElements(elements, [el.id]);
	const hasText = held.some((item) => Boolean(item.text.trim()));
	if (!hasText) return 'icon-button';
	const hasGraphic = held.some((item) => item.tag === 'svg' || item.tag === 'img');
	return hasGraphic ? 'labeled-icon-button' : 'action-button';
}

function isAddressOrField(partName: string, el: RenderedItem, held: Elements): boolean {
	if (!el.painted || el.rect.height > 56 || el.rect.width < 140) return false;
	const hint = `${el.label} ${partName}`.toLowerCase();
	return held.some((item) => item.tag === 'a') || /\b(address|url|search|input|field)\b/.test(hint);
}

function isLabelValueContainer(el: RenderedItem, elements: Elements): boolean {
	const kids = elements.filter((item) => item.parent === el.id && item.tag !== 'text');
	if (kids.length !== 2) return false;
	const hasControl = heldElements(elements, [el.id]).some((item) => Boolean(controlKind(item)));
	return !hasControl && kids.every((kid) => Boolean(kid.text.trim()) && !kid.painted);
}

function isStatusPill(partName: string, el: RenderedItem, text: string): boolean {
	if (!el.painted || el.rect.height > 36 || el.rect.width > 220 || !text || text.length > 40)
		return false;
	const spaced = partName.replace(/([a-z])([A-Z])/g, '$1 $2');
	return /\b(badge|chip|pill|status|tag)\b/i.test(spaced);
}

function isCardFrame(partName: string, el: RenderedItem, elements: Elements): boolean {
	if (!el.painted || el.rect.width < 200 || el.rect.height < 120) return false;
	const kids = elements.filter((item) => item.parent === el.id && item.tag !== 'text');
	return kids.length >= 2 && /\b(card|frame|surface|panel|container|box)\b/i.test(partName);
}

function inferBlockRole(
	partName: string,
	el: RenderedItem,
	elements: Elements
): SharedPrimitiveRole | undefined {
	if (isChatMessageBubble({ name: partName }, el, elements)) return 'message-bubble';
	if (isCardFrame(partName, el, elements)) return 'card-frame';
	return el.tag === 'ul' || el.tag === 'ol' ? 'item-list' : undefined;
}

function inferContainerRole(
	partName: string,
	el: RenderedItem,
	elements: Elements
): SharedPrimitiveRole | undefined {
	if (isSegmentedControlTrack(el, elements)) return 'segmented-control';
	if (isAddressOrField(partName, el, heldElements(elements, [el.id]))) return 'text-input';
	if (isLabelValueContainer(el, elements))
		return el.painted || /\brow\b/i.test(partName) ? 'detail-row' : 'label-value-pair';
	if (isStatusPill(partName, el, visibleTextOf(elements, el)))
		return /\bfilter\b/i.test(partName) || (/\bchip\b/i.test(partName.replace(/([a-z])([A-Z])/g, '$1 $2')) && el.rect.height >= 26)
			? 'status-chip'
			: 'status-badge';
	return inferBlockRole(partName, el, elements);
}

/** Pure: classifies a rendered shared component into a canonical UI primitive role. */
export function inferElementRole(
	partName: string,
	el: RenderedItem,
	elements: Elements
): SharedPrimitiveRole | undefined {
	const kind = controlKind(el);
	if (kind === 'button') return buttonRole(elements, el);
	if (el.tag === 'textarea') return 'textarea';
	if (kind && simpleControlRoles[kind]) return simpleControlRoles[kind];
	return inferContainerRole(partName, el, elements);
}
