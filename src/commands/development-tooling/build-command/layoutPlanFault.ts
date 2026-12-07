// @harness-uid u_kw7hf3onif
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { CropRect } from './designCropCandidates.types';
import { cropInside } from './designCropFacts';
import type { LayoutRole } from './layoutParts.types';

const containerRoles = new Set<LayoutRole>(['dialog-frame', 'app-shell']);

const rolePatterns: [LayoutRole, RegExp][] = [
	['sidebar', /\b(sidebar|side\s*bar|side\s*nav|navigation\s*rail|app\s*nav)\b/i],
	[
		'page-header',
		/\b(page\s*header|page\s*title\s*(?:bar|strip)|dialog\s*header|panel\s*header|sheet\s*header|modal\s*header)\b/i
	],
	[
		'dialog-frame',
		/\b(dialog\s*(?:frame|surface|container|shell)|modal\s*(?:frame|surface)|sheet\s*frame|drawer\s*frame)\b|\bdialog$/i
	],
	['app-shell', /\b(app\s*shell|hub\s*frame|page\s*shell)\b/i],
	['phone-tab-bar', /\b(phone\s*tab\s*bar|bottom\s*tab\s*bar|tab\s*bar|bottom\s*nav)\b/i]
];

/** Recognises when a proposed part name refers to one of the shared layout component roles. */
export function layoutRoleFromName(name: string): LayoutRole | undefined {
	for (const [role, pattern] of rolePatterns) {
		if (pattern.test(name)) return role;
	}
	return undefined;
}

/** Rejects a main section or shared component whose name redraws a layout component on this page. */
export function redrawnLayoutNameFault(
	partName: string,
	layouts: { id: string; layoutRole: LayoutRole }[]
): string | undefined {
	const role = layoutRoleFromName(partName);
	if (!role) return undefined;
	const owner = layouts.find((l) => l.layoutRole === role);
	if (!owner) return undefined;
	return `Page redraws layout component ${owner.id} as "${partName}": use the shared layout component instead.`;
}

function boxIou(a: CropRect, b: CropRect) {
	const x1 = Math.max(a.x, b.x);
	const y1 = Math.max(a.y, b.y);
	const x2 = Math.min(a.x + a.width, b.x + b.width);
	const y2 = Math.min(a.y + a.height, b.y + b.height);
	const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
	if (!inter) return 0;
	const union = a.width * a.height + b.width * b.height - inter;
	return union > 0 ? inter / union : 0;
}

function decisionFault(plan: CheckInput): string | undefined {
	const layouts = plan.layout ?? [];
	for (const l of layouts) {
		if ((l.decision === 'new') !== !l.designMatch)
			return `Invalid layout component reuse decision for ${l.name}.`;
		const existing = plan.existingLayouts?.find(
			(e) => e.layoutRole === l.layoutRole || e.id === l.id
		);
		if (existing && l.decision === 'new')
			return `Layout component ${l.id} already exists (${existing.match}): reuse it instead of creating a new one.`;
	}
	return undefined;
}

function insideChromeLayout(
	role: LayoutRole,
	part: { box: CropRect | undefined; isMain: boolean },
	lBox: CropRect | undefined
) {
	return Boolean(
		part.isMain && !containerRoles.has(role) && part.box && lBox && cropInside(part.box, lBox)
	);
}

function hitsLayout(
	l: NonNullable<CheckInput['layout']>[number],
	part: { box: CropRect | undefined; ids: string[]; isMain: boolean },
	lBox: CropRect | undefined
) {
	if ((l.artboardIndex ?? 0) > 0) return false;
	const targetBox = l.rect ?? lBox;
	const sameEl = Boolean(l.elementId && part.ids.length === 1 && part.ids[0] === l.elementId);
	const sameBox = Boolean(part.box && targetBox && boxIou(part.box, targetBox) >= 0.85);
	return sameEl || sameBox || insideChromeLayout(l.layoutRole, part, targetBox);
}

function matchesLayoutBox(
	part: { name?: string; image: string; isMain: boolean },
	layouts: NonNullable<CheckInput['layout']>,
	picByFile: Map<string, CropRect>,
	visByFile: Map<string, Visual>
): string | undefined {
	const probe = {
		box: picByFile.get(part.image),
		ids: visByFile.get(part.image)?.elementIds ?? [],
		isMain: part.isMain
	};
	const hit = layouts.find((l) => hitsLayout(l, probe, picByFile.get(l.image)));
	if (!hit) return undefined;
	return `Page redraws layout component ${hit.id} as "${part.name ?? part.image}": use the shared layout component instead.`;
}

function overlapFault(plan: CheckInput, visual: Visual[]): string | undefined {
	const layouts = plan.layout ?? [];
	if (!layouts.length) return undefined;
	const picByFile = new Map(plan.pictures.map((p) => [p.file, p]));
	const visByFile = new Map(visual.map((v) => [v.image, v]));
	const parts = [
		...plan.main.slice(1).map((p) => ({ ...p, isMain: true })),
		...plan.shared.map((p) => ({ ...p, isMain: false }))
	];
	for (const part of parts) {
		const byName = part.name ? redrawnLayoutNameFault(part.name, layouts) : undefined;
		const fault = byName ?? matchesLayoutBox(part, layouts, picByFile, visByFile);
		if (fault) return fault;
	}
	return undefined;
}

const headerPartName = /\b(header|top\s*bar|title\s*(?:bar|strip))\b/i;
const innerHeaderName = /\b(card|section|table|list|row|group|category)\s+header\b/i;

function isTopHeaderStripPart(name: string | undefined, box: CropRect | undefined): boolean {
	if (!name || !box || !headerPartName.test(name) || innerHeaderName.test(name)) return false;
	return box.y <= 160 && box.height >= 36 && box.height <= 140 && box.width >= 480;
}

function missingPageHeaderFault(plan: CheckInput): string | undefined {
	if ((plan.layout ?? []).some((l) => l.layoutRole === 'page-header')) return undefined;
	const existing = plan.existingLayouts?.find((e) => e.layoutRole === 'page-header');
	if (!existing) return undefined;
	const picByFile = new Map(plan.pictures.map((p) => [p.file, p]));
	const hit = plan.main
		.slice(1)
		.find((part) => isTopHeaderStripPart(part.name, picByFile.get(part.image)));
	if (!hit) return undefined;
	return `Page title strip "${hit.name}" must reuse existing layout component ${existing.id} (${existing.match}) instead of being planned as a new page part.`;
}

/**
 * Checks that shared layout components reuse existing definitions and that no main section or
 * non-layout shared component redraws a layout part instead of using the shared one.
 */
export function layoutPlanFault(plan: CheckInput, visual: Visual[]): string | undefined {
	return decisionFault(plan) ?? missingPageHeaderFault(plan) ?? overlapFault(plan, visual);
}
