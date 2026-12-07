// @harness-uid u_kw7hf3onif
import { hubIcons } from '../../../../packages/reports/src/utils/shared-primitives/hubIcons';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { compactDesignBrief, designSplitBudgets } from './designSectionSplit';
import type { ArtboardOutline, DesignSectionSpec } from './designSectionSplit.types';
import type { LayoutAsk } from './designFromReferences.types';

const clampDesignPrompt = (parts: string[]) =>
	parts.filter(Boolean).join('\n\n').slice(0, designSplitBudgets.maxSectionCallPromptChars);

function tokenAndIconHint(ask: LayoutAsk, allowedTokens: string[]) {
	const icons = ask.sharedShell
		? `Canonical Hub icons (${Object.keys(hubIcons).join(', ')}), set data-icon="<name>" on <svg>.`
		: 'Draw every icon as inline SVG.';
	const tokens = allowedTokens.length
		? `Allowed CSS tokens (use ONLY these --* names): ${allowedTokens.join(', ')}.`
		: 'Define light tokens on :root (color-scheme: light) and dark overrides on :root[data-theme="dark"] (color-scheme: dark).';
	return `${tokens}\n${icons}`;
}

export function outlinePrompt(ask: LayoutAsk, size: ArtboardSize, allowedTokens: string[]) {
	const shellLine = ask.sharedShell
		? 'Shared Hub shell wraps your output; plan ONLY page content sections inside .hub-shell-content (no sidebar, logo, or tabbar).'
		: 'Standalone artboard; include :root light/dark tokens and fluid base container rules (width: 100%; no fixed pixel width/height) in sharedCss.';
	return clampDesignPrompt([
		`Plan the ${ask.layout} outline (${size.width}x${size.height}) for ${ask.target} as 2 to ${designSplitBudgets.maxSectionsPerArtboard} clean UI sections.`,
		'Return {"title","pageClass","sharedCss","sections":[{"id","title","kind","spec"}]}. Keep sharedCss concise (base page container + shared tokens only). Never plan <form>, <link>, <base>, <script>, or <iframe> tags (use <div role="search"> and <div> field groups).',
		compactDesignBrief(ask.brief),
		shellLine,
		tokenAndIconHint(ask, allowedTokens)
	]);
}

export function sectionPrompt(
	ask: LayoutAsk,
	outline: ArtboardOutline,
	section: DesignSectionSpec,
	ctx: { size: ArtboardSize; allowedTokens: string[]; feedback?: string }
) {
	const box = `${ctx.size.width}x${ctx.size.height}`;
	const source = section.sourceHtml
		? `Source HTML for ONLY this section (adapt faithfully to ${ask.layout} ${box}; keep all content, selected-item detail fields, controls, and the same list structure as Source HTML):\n${section.sourceHtml.slice(0, designSplitBudgets.maxSectionSourceChars)}`
		: '';
	const cssHint = outline.sharedCss
		? `Base page CSS (already included):\n${outline.sharedCss.slice(0, designSplitBudgets.maxSharedCssHintChars)}`
		: '';
	const listRule = section.sourceHtml
		? 'keep the same list structure as Source HTML (tiles stay 2-column content-height compact tiles; n79x63 overview card rows stay rows) and keep every selected-item detail panel/card'
		: '2-column content-height compact tiles for new lists';
	const layoutRule =
		ask.layout === 'phone'
			? `Phone rules: max width 390px, no horizontal overflow, >=44px touch targets, compact icon badges in header, ${listRule}.`
			: `Keep width <= ${ctx.size.width}px with normal flow/flex, >=6px gap between chips and text, no overlapping text or fixed heights, and 2-4 column content-height compact tiles for new lists.`;
	return clampDesignPrompt([
		`Draw ONLY section "${section.title}" (id: ${section.id}, kind: ${section.kind}) for ${ask.layout} ${box} of ${ask.target} inside .${outline.pageClass}.`,
		`Section spec: ${section.spec}`,
		'Return ONLY {"css","html"} for this single section. Forbidden tags: <!doctype>, <html>, <style> inside html, <script>, <form>, <link>, <frame>, <iframe>, <object>, <embed>, <base>, on* handlers, and external URLs (use <div role="search"> instead of <form> for search bars).',
		ctx.feedback ? `Correct this measured issue in this section:\n${ctx.feedback}` : '',
		layoutRule,
		tokenAndIconHint(ask, ctx.allowedTokens),
		cssHint,
		source
	]);
}
