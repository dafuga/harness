// @harness-uid u_kw7hf3onif
import { hubIcons } from '../../../../packages/reports/src/utils/shared-primitives/hubIcons';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import {
	filterOutlineSections,
	healSharedCssForFix,
	isOverlayDesignTarget,
	needsFreshSplitOutline
} from './designConcurrency';
import { adaptSharedCssForRework } from './designRedrawCheck';
import { adaptSharedCssForSize } from './designSectionCss';
import {
	compactDesignBrief,
	designSplitBudgets,
	extractDesignSections,
	extractEmbeddedHtml
} from './designSectionSplit';
import type {
	ArtboardOutline,
	DesignSectionSpec,
	SectionDrawResult
} from './designSectionSplit.types';
import type { LayoutAsk } from './designFromReferences.types';

const clampDesignPrompt = (parts: string[]) =>
	parts.filter(Boolean).join('\n\n').slice(0, designSplitBudgets.maxSectionCallPromptChars);

export function extractedOutlineResult(
	ask: LayoutAsk,
	size: ArtboardSize,
	fixText?: string
): { outline: ArtboardOutline; existingResults?: SectionDrawResult[] } | undefined {
	if (needsFreshSplitOutline(fixText)) return undefined;
	const sourceHtml = ask.fix
		? extractEmbeddedHtml(ask.fix).html
		: (ask.existingHtml ?? extractEmbeddedHtml(ask.brief).html);
	const extracted = sourceHtml
		? extractDesignSections(sourceHtml, { sharedCssOnly: !ask.fix })
		: undefined;
	if (!extracted || extracted.sections.length < 2) return undefined;
	const sections = filterOutlineSections(ask.target, extracted.sections);
	const baseSharedCss = ask.fix
		? healSharedCssForFix(extracted.sharedCss, fixText)
		: adaptSharedCssForSize(extracted.sharedCss, size, extracted.pageClass);
	const sharedCss = adaptSharedCssForRework(
		baseSharedCss,
		ask.reworkFeedback ?? fixText,
		extracted.pageClass
	);
	const outline: ArtboardOutline = {
		title: `${ask.target.replace(/^the page\s+/i, '')}: ${ask.layout}`,
		...extracted,
		sections,
		sharedCss
	};
	const existingResults = ask.fix
		? sections.map((s) => ({ id: s.id, css: s.sourceCss ?? '', html: s.sourceHtml ?? '' }))
		: undefined;
	return { outline, existingResults };
}

function promptAllowedTokens(allowedTokens: string[]): string[] {
	if (allowedTokens.length <= 60) return allowedTokens;
	const core = allowedTokens.filter((t) =>
		/^--hx-(?:color|space|radius|font|type|border|shadow|gutter)\b/.test(t)
	);
	return core.length ? core : allowedTokens;
}

function joinSectionPrompt(fixed: string[], flex: string[], source: string): string {
	const cap = designSplitBudgets.maxSectionCallPromptChars;
	const head = fixed.filter(Boolean).join('\n\n');
	if (!source) return clampDesignPrompt([head, ...flex]);
	let budget = cap - head.length - source.length - 4;
	if (budget <= 40) return `${head.slice(0, Math.max(0, cap - source.length - 2))}\n\n${source}`;
	const kept: string[] = [];
	for (const part of flex.filter(Boolean)) {
		if (budget <= 20) break;
		const slice = part.length <= budget ? part : part.slice(0, budget);
		kept.push(slice);
		budget -= slice.length + 2;
	}
	return [head, ...kept, source].filter(Boolean).join('\n\n').slice(0, cap);
}

function tokenAndIconHint(ask: LayoutAsk, allowedTokens: string[]) {
	const shown = promptAllowedTokens(allowedTokens);
	const icons = ask.sharedShell
		? `Canonical Hub icons (${Object.keys(hubIcons).join(', ')}), set data-icon="<name>" on <svg>.`
		: 'Draw every icon as inline SVG.';
	const tokens = shown.length
		? `Allowed CSS tokens (use ONLY these --* names; note --hx-space-N tokens are literal pixels like --hx-space-6 = 6px, --hx-space-12 = 12px, --hx-space-16 = 16px, --hx-space-20 = 20px, --hx-space-24 = 24px — NEVER Tailwind N*4px): ${shown.join(', ')}. For filled primary buttons, pair background: var(--hx-color-primary) with color: var(--hx-color-primary-contrast) (never pair var(--hx-color-primary-fill) with var(--hx-color-primary-contrast)).`
		: 'Define light tokens on :root (color-scheme: light) and dark overrides on :root[data-theme="dark"] (color-scheme: dark).';
	return `${tokens}\n${icons}`;
}

function outlineShellLine(ask: LayoutAsk, isOverlay: boolean): string {
	if (ask.sharedShell) {
		return 'Shared Hub shell wraps your output; plan ONLY page content sections inside .hub-shell-content (no sidebar, logo, or tabbar), keeping .pageClass on background: var(--hx-color-background).';
	}
	if (isOverlay) {
		return 'Standalone overlay artboard; the tool already injects :root light/dark --hx-* tokens and .hx-overlay-scrim > [role="dialog"] framing — NEVER redefine :root or --hx-* tokens in sharedCss, and keep sharedCss to interior layout helpers only.';
	}
	return 'Standalone artboard; include :root light/dark tokens and fluid base container rules (width: 100%; no fixed pixel width/height) in sharedCss.';
}

export function outlinePrompt(ask: LayoutAsk, size: ArtboardSize, allowedTokens: string[]) {
	const isOverlay = isOverlayDesignTarget(ask.target);
	const shellLine = outlineShellLine(ask, isOverlay);
	const lead = isOverlay
		? `Plan the ${ask.layout} dialog/sheet outline (${size.width}x${size.height}) for ${ask.target} as 2 to 3 interior sections inside the single .pageClass [role="dialog"] surface (1: dialog header with left-aligned <h1> title + top-right >=44x44px close button, 2: dialog body fields/choices, 3: dialog footer with Cancel + one filled primary button). NEVER set min-height, height: 100%, or 100vh on .pageClass (it is the content-sized modal/sheet card inside .hx-overlay-scrim) and NEVER plan a separate background page form or nested dialog.`
		: `Plan ONLY the resting ${ask.layout} outline (${size.width}x${size.height}) for ${ask.target} as 2 to 3 clean UI sections (1: top header with h1 + primary action buttons + optional <div role="search"> ONLY — no status line or counts, 2: the ONE main UI piece — multi-column content-height compact tiles for new lists, 3: one quiet plain unboxed muted <p> status line below the main piece with NO pill/chip background, NO colored status dot, NO total item count, and NO duplicate buttons). NEVER plan modal dialogs, sheets, drawers, or inline create/edit forms as sections on a page artboard.`;
	return clampDesignPrompt([
		lead,
		'Return {"title","pageClass","sharedCss","sections":[{"id","title","kind","spec"}]}. Keep sharedCss concise (base page container + shared tokens only, never aspect-ratio: 1/1 on tiles). Never plan <form>, <link>, <base>, <script>, or <iframe> tags (use <div role="search"> and <div> field groups). Keep reasoning brief.',
		compactDesignBrief(ask.brief),
		shellLine,
		tokenAndIconHint(ask, allowedTokens)
	]);
}

function gridColumnsRule(isOverlay: boolean, width: number): string {
	if (isOverlay) {
		return 'at most 2 columns (repeat(2, minmax(0, 1fr))) for choice grids inside the <=680px dialog';
	}
	if (width >= 1200) {
		return '3-4 column compact tiles (12px padding, 10px gap, 6-8 items max so all tiles and the footer fit visibly within 900px height)';
	}
	return '2-3 column content-height compact tiles';
}

export function sectionPrompt(
	ask: LayoutAsk,
	outline: ArtboardOutline,
	section: DesignSectionSpec,
	ctx: { size: ArtboardSize; allowedTokens: string[]; feedback?: string }
) {
	const isOverlay = isOverlayDesignTarget(ask.target);
	const box = `${ctx.size.width}x${ctx.size.height}`;
	const source = section.sourceHtml
		? `Source HTML for ONLY this section (adapt faithfully to ${ask.layout} ${box}; keep the EXACT SAME items, fields, labels, choices, action buttons, font-family, selected-item detail fields, and list structure — NEVER drop items, actions, or font-family, and change ONLY what the review comments ask for):\n${section.sourceHtml.slice(0, designSplitBudgets.maxSectionSourceChars)}`
		: '';
	const sourceCssHint = section.sourceCss
		? `Existing CSS for ONLY this section (keep font-family and layout rules unless feedback asks to change them):\n${section.sourceCss.slice(0, designSplitBudgets.maxSharedCssHintChars)}`
		: '';
	const cssHint = outline.sharedCss
		? `Base page CSS (already included):\n${outline.sharedCss.slice(0, designSplitBudgets.maxSharedCssHintChars)}`
		: '';
	const listRule = section.sourceHtml
		? 'keep the same list structure as Source HTML (tiles stay 2-column content-height compact tiles; n79x63 overview card rows stay rows) and keep every selected-item detail panel/card'
		: '2-column content-height compact tiles for new lists';
	const gridCols = gridColumnsRule(isOverlay, ctx.size.width);
	const layoutRule =
		ask.layout === 'phone'
			? `Phone rules: max width 390px, no horizontal overflow, >=44px touch targets, compact icon badges in header, ${listRule}.`
			: `Keep width <= ${ctx.size.width}px with normal flow/flex, >=6px gap between chips and text, no overlapping text or fixed heights, and ${gridCols} for new lists.`;
	const overlayRule = isOverlay
		? 'Overlay rule: the tool wraps all sections inside ONE content-height .hx-overlay-scrim > [role="dialog"] modal/sheet card (max-width 680px, 24px padding) and injects :root/--hx-* tokens. Draw ONLY this interior dialog section (<header>, field/choice <div>s, or <footer>) with 0 outer horizontal padding/margin so header, fields, and footer share one left/right edge; inside dialogs use at most 2 columns (repeat(2, minmax(0, 1fr))) for choice tiles and never break labels or emails mid-word (no word-break: break-all); in the header left-align <h1> and put a >=44x44px close button at top-right (justify-content: space-between) — NEVER wrap your section in its own .modal, .dialog, .sheet, .scrim, or role="dialog", and NEVER draw a background host page or duplicate action row.'
		: '';
	const productRule =
		'Product rules: .pageClass already provides outer page padding (keep child section outer horizontal padding/margin at 0 so header, tiles, and quiet status align on the exact same left and right edges); --hx-space-N tokens are literal pixels (--hx-space-6 = 6px, --hx-space-12 = 12px, --hx-space-16 = 16px, --hx-space-20 = 20px — NEVER use --hx-space-2..6 for 8..24px section/button gaps or button padding); keep resting primary action buttons enabled (NEVER add disabled, aria-disabled="true", or reduced opacity on primary action buttons, and give action buttons >=10px 18px padding with >=12px gap between buttons); size tiles to content height (NEVER use aspect-ratio: 1/1 or tall fixed heights); use ONLY neutral role handles/emails (ops@atlas.example, team@birch.example, studio-admin — NEVER human first.last handles like dana.ruiz); for <div role="search"> put border/background ONLY on the outer wrapper and give inner <input> border: 0; background: transparent; style quiet status footers as plain unboxed muted <p role="status"> text (no pill/chip background or green dot); never invent Secure notes, Password Generator, or Payment cards; never write internal/debug jargon like "Run time not measured"; never duplicate status lines, item counts, "Show N more", or buttons from sibling sections; use var(--hx-color-surface-card) + var(--hx-color-text) + var(--hx-color-border) for secondary buttons; keep reasoning brief.';
	const feedbackHeading = ask.fix
		? 'Correct this measured issue in this section:'
		: 'Apply these review comments from Daniel to this section (these requested changes OVERRIDE conflicting rules in Existing CSS — update font sizes, columns, spacing, and colours as requested, while keeping all prior items, labels, action buttons, and font family intact):';
	return joinSectionPrompt(
		[
			`Draw ONLY section "${section.title}" (id: ${section.id}, kind: ${section.kind}) for ${ask.layout} ${box} of ${ask.target} inside .${outline.pageClass}.`,
			`Section spec: ${section.spec}`,
			'Return ONLY {"css","html"} for this single section. Forbidden tags: <!doctype>, <html>, <style> inside html, <script>, <form>, <link>, <frame>, <iframe>, <object>, <embed>, <base>, on* handlers, and external URLs (use <div role="search"> instead of <form> for search bars).',
			ctx.feedback ? `${feedbackHeading}\n${ctx.feedback.slice(0, 2_400)}` : '',
			overlayRule,
			layoutRule,
			productRule
		],
		[tokenAndIconHint(ask, ctx.allowedTokens), sourceCssHint, cssHint],
		source
	);
}
