// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { climb } from './designReferenceDrawing';
import {
	filterOutlineSections,
	healSharedCssForFix,
	needsFreshSplitOutline,
	runDesignWave,
	sanitizeDrawnHtml
} from './designConcurrency';
import { checkArtboard } from './designReferenceArtboards';
import { renderedCheck } from './designReferenceRender';
import { adaptSharedCssForSize } from './designSectionCss';
import { outlinePrompt, sectionPrompt } from './designSectionPrompts';
import { scopedSectionFeedback, syncedDesktopFeedback } from './designSectionMatch';
import {
	assembleSectionArtboard,
	designSplitBudgets,
	extractDesignSections,
	extractEmbeddedHtml,
	matchFailingSectionIds,
	sectionForbiddenTagFeedback,
	unescapeDoubleEscaped
} from './designSectionSplit';
import type {
	ArtboardOutline,
	DesignSectionSpec,
	SectionDrawResult,
	SplitDrawContext
} from './designSectionSplit.types';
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

/** Whether this layout draw should split into bounded outline + per-section Haiku max calls. */
export function shouldSplitDesignDraw(
	session: DrawSession,
	singlePromptLength: number,
	sourceHtml?: string
) {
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

function extractedOutlineResult(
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
	const sharedCss = ask.fix
		? healSharedCssForFix(extracted.sharedCss, fixText)
		: adaptSharedCssForSize(extracted.sharedCss, size, extracted.pageClass);
	const outline: ArtboardOutline = {
		title: `${ask.target.replace(/^the page\s+/i, '')}: ${ask.layout}`,
		...extracted,
		sections,
		sharedCss
	};
	const existingResults = ask.fix
		? sections.map((s) => ({ id: s.id, css: '', html: s.sourceHtml ?? '' }))
		: undefined;
	return { outline, existingResults };
}

async function resolveOutline(
	ask: LayoutAsk,
	tools: DrawTools,
	ctx: Pick<SplitDrawContext, 'size' | 'allowedTokens' | 'images'>
): Promise<{ outline: ArtboardOutline; existingResults?: SectionDrawResult[] }> {
	const fixText = ask.fix ? extractEmbeddedHtml(ask.fix).text : undefined;
	const reused = extractedOutlineResult(ask, ctx.size, fixText);
	if (reused) return reused;
	const outlineAsk = fixText ? { ...ask, brief: `${ask.brief}\n\n${fixText}` } : ask;
	const step = {
		stage: ask.layout,
		part: 'outline',
		...(ask.model ? { model: ask.model } : {}),
		prompt: outlinePrompt(outlineAsk, ctx.size, ctx.allowedTokens),
		images: ctx.images,
		schema: artboardOutlineSchema
	};
	const planned = await climb(tools.session, step, () => {});
	return { outline: { ...planned, sections: filterOutlineSections(ask.target, planned.sections) } };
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
			stage: ask.layout,
			part: `section-${target.index}`,
			...(ask.model ? { model: ask.model } : {}),
			prompt: sectionPrompt(ask, target.outline, section, { ...ctx, feedback }),
			images: ctx.images,
			schema: sectionDrawSchema
		};
		const drawn = await climb(tools.session, step, () => {});
		const tagFeedback = sectionForbiddenTagFeedback(drawn.html);
		if (!tagFeedback) return { id: target.section.id, css: drawn.css, html: drawn.html };
		if (attempt >= 2) {
			const cleaned = sanitizeDrawnHtml(drawn.html);
			const left = sectionForbiddenTagFeedback(cleaned);
			if (!left) return { id: target.section.id, css: drawn.css, html: cleaned };
			throw new ExpectedCliError(`${ask.layout} artboard: ${left}`);
		}
		section = { ...section, sourceHtml: drawn.html };
		feedback = tagFeedback;
	}
}

function keptSectionFeedback(
	kept: SectionDrawResult | undefined,
	redrawIds: Set<string>,
	fallback?: string
) {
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
		existingResults && feedback
			? matchFailingSectionIds(existingResults, feedback)
			: outline.sections.map((s) => s.id)
	);
	const desktopDoc =
		ask.fix && ask.layout !== 'desktop'
			? extractDesignSections(extractEmbeddedHtml(ask.brief).html ?? '')
			: undefined;
	const byId = new Map((existingResults ?? []).map((r) => [r.id, r]));
	return runDesignWave(tools.session, outline.sections, async (section, index) => {
		const kept = byId.get(section.id);
		const own = existingResults
			? scopedSectionFeedback(section.id, existingResults, feedback)
			: feedback;
		const plan = keptSectionFeedback(kept, redrawIds, own);
		if (plan.reuse) return kept!;
		const fb = syncedDesktopFeedback(plan.feedback, desktopDoc?.sections, section.id, index);
		return drawOneSection(ask, tools, { outline, section, index }, { ...ctx, feedback: fb });
	});
}

async function repairFailingSections(
	ask: LayoutAsk,
	tools: DrawTools,
	state: { outline: ArtboardOutline; results: SectionDrawResult[]; failure: string },
	ctx: SplitDrawContext
) {
	const failingIds = new Set(matchFailingSectionIds(state.results, state.failure));
	const indices = state.outline.sections
		.map((sec, index) => ({ sec, index }))
		.filter(({ sec }) => failingIds.has(sec.id));
	await runDesignWave(tools.session, indices, async ({ sec, index }) => {
		const section = { ...sec, sourceHtml: state.results[index].html };
		const feedback = sectionForbiddenTagFeedback(section.sourceHtml) ?? state.failure;
		const target = { outline: state.outline, section, index };
		state.results[index] = await drawOneSection(ask, tools, target, { ...ctx, feedback });
	});
}

/** Draws a large artboard as bounded outline + per-section Haiku max calls with deterministic merge & targeted repair. */
export async function drawSplitLayout(ask: LayoutAsk, tools: DrawTools, ctx: SplitDrawContext) {
	const resolved = await resolveOutline(ask, tools, ctx);
	const results = await drawInitialSections(ask, tools, resolved, ctx);
	for (let repair = 0; repair < 3; repair++) {
		const opts = { size: ctx.size, hasSharedShell: Boolean(ask.sharedShell) };
		const full = ctx.compose(assembleSectionArtboard(resolved.outline, results, opts));
		try {
			checkArtboard(ask.layout, ctx.size)(full);
			const file = 'step-' + (tools.session.attempts.length + 1) + '-' + ask.layout + '.png';
			const renderOpts = { size: ctx.size, run: tools.session.run, file, compare: ctx.compare };
			await renderedCheck(tools.browser, full, renderOpts);
			return { ...full, size: ctx.size };
		} catch (error) {
			if (!(error instanceof ExpectedCliError) || repair === 2) throw error;
			const state = { outline: resolved.outline, results, failure: error.message };
			await repairFailingSections(ask, tools, state, ctx);
		}
	}
	throw new ExpectedCliError(ask.layout + ' artboard: split section assembly failed.');
}
