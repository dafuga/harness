// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { hubIcons } from '../../../../packages/reports/src/utils/shared-primitives/hubIcons';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { climb } from './designReferenceDrawing';
import { checkArtboard } from './designReferenceArtboards';
import { renderedCheck } from './designReferenceRender';
import {
	assembleSectionArtboard, compactDesignBrief, designSplitBudgets, extractDesignSections,
	extractEmbeddedHtml, matchFailingSectionIds, sectionForbiddenTagFeedback, unescapeDoubleEscaped
} from './designSectionSplit';
import type { ArtboardOutline, DesignSectionSpec, SectionDrawResult, SplitDrawContext } from './designSectionSplit.types';
import type { DrawTools, LayoutAsk } from './designFromReferences.types';
import type { DrawSession } from './designReferenceDrawing.types';

const sectionSpecSchema = z.object({
	id: z.string().trim().min(1).max(40),
	title: z.string().trim().min(1).max(80),
	kind: z.enum(['header', 'actions', 'main', 'list', 'detail', 'status', 'dialog', 'other']),
	spec: z.string().trim().min(1).max(500)
});

export const artboardOutlineSchema = z.object({
	title: z.string().trim().min(1).max(120),
	pageClass: z.string().trim().min(1).max(60),
	sharedCss: z.string().transform(unescapeDoubleEscaped),
	sections: z.array(sectionSpecSchema).min(1).max(designSplitBudgets.maxSectionsPerArtboard)
});

export const sectionDrawSchema = z.object({
	css: z.string().transform(unescapeDoubleEscaped),
	html: z.string().trim().min(1).transform(unescapeDoubleEscaped)
});

const clampDesignPrompt = (parts: string[]) =>
	parts.filter(Boolean).join('\n\n').slice(0, designSplitBudgets.maxSectionCallPromptChars);

/** Whether this layout draw should split into bounded outline + per-section Haiku max calls. */
export function shouldSplitDesignDraw(session: DrawSession, singlePromptLength: number, sourceHtml?: string) {
	if (!(session.splitSections ?? !session.call)) return false;
	return (
		singlePromptLength > designSplitBudgets.maxSingleDrawPromptChars ||
		(sourceHtml?.length ?? 0) > designSplitBudgets.maxInlineSourceHtmlChars
	);
}

/** Whether an error message from a single-shot draw indicates a Haiku max call-limit timeout worth splitting. */
export function isDesignCallLimitMessage(message: string) {
	return /ran past the call limit|gave no answer within/i.test(message);
}

function tokenAndIconHint(ask: LayoutAsk, allowedTokens: string[]) {
	const icons = ask.sharedShell
		? `Canonical Hub icons (${Object.keys(hubIcons).join(', ')}), set data-icon="<name>" on <svg>.`
		: 'Draw every icon as inline SVG.';
	const tokens = allowedTokens.length
		? `Allowed CSS tokens (use ONLY these --* names): ${allowedTokens.join(', ')}.`
		: 'Define light tokens on :root (color-scheme: light) and dark overrides on :root[data-theme="dark"] (color-scheme: dark).';
	return `${tokens}\n${icons}`;
}

function outlinePrompt(ask: LayoutAsk, size: ArtboardSize, allowedTokens: string[]) {
	const shellLine = ask.sharedShell
		? 'Shared Hub shell wraps your output; plan ONLY page content sections inside .hub-shell-content (no sidebar, logo, or tabbar).'
		: 'Standalone artboard; include :root light/dark tokens and base container rules in sharedCss.';
	return clampDesignPrompt([
		`Plan the ${ask.layout} outline (${size.width}x${size.height}) for ${ask.target} as 2 to ${designSplitBudgets.maxSectionsPerArtboard} clean UI sections.`,
		compactDesignBrief(ask.brief),
		shellLine,
		tokenAndIconHint(ask, allowedTokens),
		'Return {"title","pageClass","sharedCss","sections":[{"id","title","kind","spec"}]}. Keep sharedCss concise (base page container + shared tokens only).'
	]);
}

function sectionPrompt(
	ask: LayoutAsk,
	outline: ArtboardOutline,
	section: DesignSectionSpec,
	ctx: { size: ArtboardSize; allowedTokens: string[]; feedback?: string }
) {
	const box = `${ctx.size.width}x${ctx.size.height}`;
	const source = section.sourceHtml
		? `Source HTML for ONLY this section (adapt faithfully to ${ask.layout} ${box}; keep all content and controls):\n${section.sourceHtml.slice(0, designSplitBudgets.maxSectionSourceChars)}`
		: '';
	const cssHint = outline.sharedCss
		? `Base page CSS (already included):\n${outline.sharedCss.slice(0, designSplitBudgets.maxSharedCssHintChars)}`
		: '';
	const layoutRule =
		ask.layout === 'phone'
			? 'Phone rules: max width 390px, no horizontal overflow, >=44px touch targets, compact icon badges in header, 2-column content-height compact tiles for new lists.'
			: `Keep width <= ${ctx.size.width}px with normal flow/flex, >=6px gap between chips and text, no overlapping text or fixed heights.`;
	return clampDesignPrompt([
		`Draw ONLY section "${section.title}" (id: ${section.id}, kind: ${section.kind}) for ${ask.layout} ${box} of ${ask.target} inside .${outline.pageClass}.`,
		`Section spec: ${section.spec}`,
		layoutRule,
		tokenAndIconHint(ask, ctx.allowedTokens),
		cssHint,
		source,
		ctx.feedback ? `Correct this measured issue in this section:\n${ctx.feedback}` : '',
		'Return ONLY {"css","html"} for this single section. Forbidden tags: <!doctype>, <html>, <style> inside html, <script>, <form>, <link>, <frame>, <iframe>, <object>, <embed>, <base>, on* handlers, and external URLs (use <div role="search"> instead of <form> for search bars).'
	]);
}

async function resolveOutline(
	ask: LayoutAsk,
	tools: DrawTools,
	ctx: Pick<SplitDrawContext, 'size' | 'allowedTokens' | 'images'>
): Promise<{ outline: ArtboardOutline; existingResults?: SectionDrawResult[] }> {
	const sourceHtml = ask.fix
		? extractEmbeddedHtml(ask.fix).html
		: (ask.existingHtml ?? extractEmbeddedHtml(ask.brief).html);
	const extracted = sourceHtml ? extractDesignSections(sourceHtml) : undefined;
	if (extracted && extracted.sections.length >= 2) {
		const outline: ArtboardOutline = { title: `${ask.target.replace(/^the page\s+/i, '')}: ${ask.layout}`, ...extracted };
		const existingResults = ask.fix
			? extracted.sections.map((s) => ({ id: s.id, css: '', html: s.sourceHtml ?? '' }))
			: undefined;
		return { outline, existingResults };
	}
	const step = {
		stage: ask.layout, part: 'outline', ...(ask.model ? { model: ask.model } : {}),
		prompt: outlinePrompt(ask, ctx.size, ctx.allowedTokens), images: ctx.images, schema: artboardOutlineSchema
	};
	return { outline: await climb(tools.session, step, () => {}) };
}

async function drawOneSection(
	ask: LayoutAsk,
	tools: DrawTools,
	target: { outline: ArtboardOutline; section: DesignSectionSpec; index: number },
	ctx: { size: ArtboardSize; allowedTokens: string[]; images: Buffer[]; feedback?: string }
): Promise<SectionDrawResult> {
	let section = target.section;
	let feedback = ctx.feedback;
	for (let attempt = 0; ; attempt++) {
		const step = {
			stage: ask.layout, part: `section-${target.index}`, ...(ask.model ? { model: ask.model } : {}),
			prompt: sectionPrompt(ask, target.outline, section, { ...ctx, feedback }), images: ctx.images, schema: sectionDrawSchema
		};
		const drawn = await climb(tools.session, step, () => {});
		const tagFeedback = sectionForbiddenTagFeedback(drawn.html);
		if (!tagFeedback) return { id: target.section.id, css: drawn.css, html: drawn.html };
		if (attempt >= 2) throw new ExpectedCliError(`${ask.layout} artboard: ${tagFeedback}`);
		section = { ...section, sourceHtml: drawn.html };
		feedback = tagFeedback;
	}
}

function keptSectionFeedback(kept: SectionDrawResult | undefined, redrawIds: Set<string>, fallback?: string) {
	if (!kept) return { reuse: false, feedback: fallback };
	const tagFeedback = sectionForbiddenTagFeedback(kept.html);
	if (tagFeedback) return { reuse: false, feedback: tagFeedback };
	return { reuse: !redrawIds.has(kept.id), feedback: fallback };
}

async function drawInitialSections(
	ask: LayoutAsk,
	tools: DrawTools,
	resolved: { outline: ArtboardOutline; existingResults?: SectionDrawResult[] },
	ctx: SplitDrawContext
) {
	const { outline, existingResults } = resolved;
	const feedback = ask.fix ? extractEmbeddedHtml(ask.fix).text : undefined;
	const redrawIds = new Set(
		existingResults && feedback ? matchFailingSectionIds(existingResults, feedback) : outline.sections.map((s) => s.id)
	);
	const byId = new Map((existingResults ?? []).map((r) => [r.id, r]));
	const results: SectionDrawResult[] = [];
	for (const [index, section] of outline.sections.entries()) {
		const kept = byId.get(section.id);
		const plan = keptSectionFeedback(kept, redrawIds, feedback);
		results.push(
			plan.reuse ? kept! : await drawOneSection(ask, tools, { outline, section, index }, { ...ctx, feedback: plan.feedback })
		);
	}
	return results;
}

async function repairFailingSections(
	ask: LayoutAsk,
	tools: DrawTools,
	state: { outline: ArtboardOutline; results: SectionDrawResult[]; failure: string },
	ctx: SplitDrawContext
) {
	const failingIds = new Set(matchFailingSectionIds(state.results, state.failure));
	for (const [index, sec] of state.outline.sections.entries()) {
		if (!failingIds.has(sec.id)) continue;
		const section = { ...sec, sourceHtml: state.results[index].html };
		const feedback = sectionForbiddenTagFeedback(section.sourceHtml) ?? state.failure;
		state.results[index] = await drawOneSection(ask, tools, { outline: state.outline, section, index }, { ...ctx, feedback });
	}
}

/** Draws a large artboard as bounded outline + per-section Haiku max calls with deterministic merge & targeted repair. */
export async function drawSplitLayout(ask: LayoutAsk, tools: DrawTools, ctx: SplitDrawContext) {
	const resolved = await resolveOutline(ask, tools, ctx);
	const results = await drawInitialSections(ask, tools, resolved, ctx);
	for (let repair = 0; repair < 3; repair++) {
		const full = ctx.compose(
			assembleSectionArtboard(resolved.outline, results, { size: ctx.size, hasSharedShell: Boolean(ask.sharedShell) })
		);
		try {
			checkArtboard(ask.layout, ctx.size)(full);
			const file = 'step-' + (tools.session.attempts.length + 1) + '-' + ask.layout + '.png';
			await renderedCheck(tools.browser, full, { size: ctx.size, run: tools.session.run, file, compare: ctx.compare });
			return { ...full, size: ctx.size };
		} catch (error) {
			if (!(error instanceof ExpectedCliError) || repair === 2) throw error;
			await repairFailingSections(ask, tools, { outline: resolved.outline, results, failure: error.message }, ctx);
		}
	}
	throw new ExpectedCliError(ask.layout + ' artboard: split section assembly failed.');
}
