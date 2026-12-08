// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { climb } from './designReferenceDrawing';
import { filterOutlineSections, runDesignWave, sanitizeDrawnHtml } from './designConcurrency';
import { checkArtboard } from './designReferenceArtboards';
import { renderedCheck } from './designReferenceRender';
import { extractUndefinedVarNames, healUndefinedVarsInCss } from './designSectionCss';
import { extractedOutlineResult, outlinePrompt, sectionPrompt } from './designSectionPrompts';
import {
	keptSectionFeedback,
	scopedSectionFeedback,
	syncedDesktopFeedback
} from './designSectionMatch';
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

function extractReworkFeedback(ask: LayoutAsk): string | undefined {
	if (ask.reworkFeedback?.trim()) return ask.reworkFeedback.trim();
	const match =
		/Review comments from Daniel[^\n]*:\n([\s\S]*?)(?:\n\nFollow the project design rules:|\n\nKeep the |$)/i.exec(
			ask.brief
		);
	const text = match?.[1]?.trim();
	return text?.length ? text : undefined;
}

async function drawInitialSections(
	ask: LayoutAsk,
	tools: DrawTools,
	resolved: { outline: ArtboardOutline; existingResults?: SectionDrawResult[] },
	ctx: SplitDrawContext
) {
	const { outline, existingResults } = resolved;
	const feedback = ask.fix ? extractEmbeddedHtml(ask.fix).text : extractReworkFeedback(ask);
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

function resolveRepairIds(
	state: { outline: ArtboardOutline; results: SectionDrawResult[]; failure: string },
	unsetVars: string[],
	sharedChanged: boolean
): Set<string> {
	if (!unsetVars.length) return new Set(matchFailingSectionIds(state.results, state.failure));
	const unsetIds = state.results
		.filter((r) => unsetVars.some((name) => r.css.includes(name) || r.html.includes(name)))
		.map((r) => r.id);
	if (sharedChanged || unsetIds.length) return new Set(unsetIds);
	return new Set(matchFailingSectionIds(state.results, state.failure));
}

async function repairFailingSections(
	ask: LayoutAsk,
	tools: DrawTools,
	state: { outline: ArtboardOutline; results: SectionDrawResult[]; failure: string },
	ctx: SplitDrawContext
) {
	const unsetVars = extractUndefinedVarNames(state.failure);
	const healedShared = healUndefinedVarsInCss(state.outline.sharedCss, unsetVars);
	const sharedChanged = healedShared !== state.outline.sharedCss;
	state.outline.sharedCss = healedShared;
	const failingIds = resolveRepairIds(state, unsetVars, sharedChanged);
	if (!failingIds.size) return;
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
		const opts = {
			size: ctx.size,
			hasSharedShell: Boolean(ask.sharedShell),
			themeTokensCss: ctx.themeTokensCss,
			isOverlay: Boolean(
				ask.target && /(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(ask.target)
			)
		};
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
