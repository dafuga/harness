// @harness-uid u_slotmap1
import {
	CARD_MAPPERS,
	cardName,
	extractCardRawSlots,
	extractFirstCardHtml,
	VARIANT_CLASS_RE
} from './uiWiringSlotMapCards';
import { deriveExplorerBreadcrumbSlotMap } from './uiWiringSlotMapExplorer';
import {
	deriveGenericBindingSlotMaps,
	deriveHomeAndSettingsSlotMaps,
	deriveNeedsYouAnswerSlotMaps,
	deriveSpecialComponentSlotMaps
} from './uiWiringSlotMapPages';
import type { BindingLike, ComponentSlotMap, DesignView } from './uiWiringSlotMap.types';

export {
	slotKindSchema,
	componentSlotSchema,
	componentSlotMapSchema,
	type ComponentSlot,
	type ComponentSlotMap
} from './uiWiringSlotMap.types';
export { missingPreviewAssetIssues, slotMapIssues, slotMapPromptSection } from './uiWiringSlotMapVerify';

function deriveCardSlotMaps(
	design: readonly DesignView[],
	bindings: readonly BindingLike[],
	covered: Set<string>
): ComponentSlotMap[] {
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html;
	if (!html) return [];
	const card = extractFirstCardHtml(html);
	if (!card) return [];
	const rawSlots = extractCardRawSlots(card.markup);
	if (!rawSlots.length) return [];
	const cardComponents = [...new Set(bindings.map((b) => b.component).filter((c) => CARD_MAPPERS[cardName(c)]))];
	const hasVariants = VARIANT_CLASS_RE.test(card.markup);
	const out: ComponentSlotMap[] = [];
	for (const component of cardComponents) {
		const name = cardName(component);
		const spec = CARD_MAPPERS[name];
		covered.add(component);
		const slots = rawSlots.map(spec.map);
		if (name === 'TaskCard' && /\bny-glyph\b/.test(card.markup)) {
			slots.push({
				selector: '.ny-glyph',
				kind: 'preview',
				droppedReason: 'TaskSummary has no kind field; use one consistent task glyph rather than varying by a nonexistent task.kind'
			});
		}
		out.push({ component, containerSelector: card.containerSelector, slots, ...(hasVariants ? { tileVariantField: spec.variantField } : {}) });
	}
	return out;
}

export function deriveComponentSlotMaps(
	target: string,
	design: readonly DesignView[],
	bindings: readonly BindingLike[]
): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	const covered = new Set<string>();
	for (const m of deriveNeedsYouAnswerSlotMaps(target, bindings)) {
		covered.add(m.component);
		out.push(m);
	}
	out.push(...deriveCardSlotMaps(design, bindings, covered));
	const crumbMap = deriveExplorerBreadcrumbSlotMap(target, bindings);
	if (crumbMap) out.push(crumbMap);
	for (const m of deriveHomeAndSettingsSlotMaps(target, bindings)) {
		covered.add(m.component);
		out.push(m);
	}
	out.push(...deriveSpecialComponentSlotMaps(target, bindings, covered));
	if (!out.length) out.push(...deriveGenericBindingSlotMaps(bindings, covered));
	return out;
}
