// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { hubIcons } from '../../../../packages/reports/src/utils/shared-primitives/hubIcons';
import { drawArtboard } from './designReferenceDrawing';
import { sanitizeDrawnHtml } from './designConcurrency';
import { maybeOverlaySkeleton } from './designOverlaySkeleton';
import { resolveOverlayDesignTokens } from './designOverlaySplit';
import {
	drawSplitLayout,
	isDesignCallLimitMessage,
	shouldSplitDesignDraw
} from './designSectionDraw';
import { extractEmbeddedHtml } from './designSectionSplit';
import { largestFills, pictureFills } from './designReferenceFills';
import { referenceFailure, renderedCheck, shrunkPictures } from './designReferenceRender';
import {
	checkArtboard,
	layoutPictures,
	layoutReference,
	layoutSize,
	referenceLayouts,
	referencePrompt
} from './designReferenceArtboards';
import {
	composeSharedShellArtboard,
	extractPageContent,
	isFullArtboardHtml,
	renderSharedShell
} from './designSharedShell';
import type { Drawn, DrawTools, LayoutAsk } from './designFromReferences.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** A folder that keeps the run's evidence, and an empty one the model calls work in. */
export async function runFolders(root: string, name: string) {
	const folder = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	return {
		run: await mkdtemp(join(folder, 'run-')),
		cwd: await mkdtemp(join(tmpdir(), 'harness-design-model-'))
	};
}

function layoutStepPrompt(
	prompt: string,
	layout: ReferenceLayout,
	ask: LayoutAsk,
	size: ReturnType<typeof layoutSize>
) {
	const renderedShell = ask.sharedShell
		? renderSharedShell(ask.sharedShell, ask.target, layout, size)
		: undefined;
	const phoneLogoNote =
		layout === 'phone' && ask.sharedShell
			? ` Never draw custom V/X/H/diamond SVG or CSS logos in Phone <header>; if a header brand is shown, use only ${ask.sharedShell.logoSvg} beside "${ask.sharedShell.brand}".`
			: '';
	const iconRule = ask.sharedShell
		? ` For page icons, use the canonical Hub icon set (${Object.keys(hubIcons).join(', ')}) and set data-icon="<name>" on each <svg> so plans and builds share one icon source.`
		: '';
	const shellNote = renderedShell
		? `\n\nShared layout component from the registry (DO NOT draw your own sidebar, logo, nav links, or phone bottom tab bar, and never style [data-harness-component='sidebar'] or .sidebar-brand pseudo-elements; the command wraps your output inside this exact shell with active nav "${layout === 'phone' ? renderedShell.activeTab : renderedShell.activeNav}"):\n${renderedShell.markup}\n\nKeep the top header bar on the SAME page canvas background (var(--hx-color-background) — cream in light mode, deep navy in dark mode — with a 1px solid var(--hx-color-border) bottom border; NEVER paint the top header bar with var(--hx-color-surface) or a contrasting light-blue band). Draw ONLY the page content and its <style> block to sit inside <div class="hub-shell-content"><!-- PAGE_CONTENT --></div> (return {"title","html"} without <!doctype>, <html>, <meta name="artboard-size">, <aside>, or .tabbar).${phoneLogoNote}${iconRule}`
		: '';
	if (ask.fix) return `${prompt}${shellNote}\n\n${ask.fix}`;
	if (ask.existingHtml)
		return `${prompt}${shellNote}\n\nExisting ${layout} artboard to rework (KEEP all existing content, list items, labels, action buttons, and font-family; change ONLY what the review comments ask for):\n${ask.existingHtml}`;
	return `${prompt}${shellNote}`;
}

const sharedShellWritten =
	'The shared Hub wrapper injects the light (:root) and dark (:root[data-theme="dark"]) project design tokens and complete HTML shell; use var(--hx-*) tokens for every colour so light and dark render cleanly, and return ONLY {"title","html"} for inside <div class="hub-shell-content"><!-- PAGE_CONTENT --></div> without <!doctype>, <html>, <aside>, or .tabbar.';

function definedTokenNames(css: string): string[] {
	const names = new Set<string>();
	for (const [, name] of css.matchAll(/(?:^|[;{\s"'])(--[\w-]+)\s*:/g)) names.add(name);
	return [...names].sort();
}

function sharedShellTokenPrompt(shell: NonNullable<LayoutAsk['sharedShell']>): string {
	const allowed = definedTokenNames(`${shell.lightTokensCss}\n${shell.darkTokensCss}`);
	if (!allowed.length) return sharedShellWritten;
	return `${sharedShellWritten}\nAllowed CSS custom properties injected by the shell (use ONLY these --* token names; never invent undefined --hx-* variables; for filled primary buttons pair background: var(--hx-color-primary) with color: var(--hx-color-primary-contrast), never var(--hx-color-primary-fill) with var(--hx-color-primary-contrast)): ${allowed.join(', ')}.`;
}

const shellComposer =
	(
		ask: LayoutAsk,
		size: LayoutAsk['pictures'] extends never ? never : ReturnType<typeof layoutSize>,
		alwaysWrap: boolean
	) =>
	<T extends { title: string; html: string }>(made: T): T => {
		const clean = { ...made, html: sanitizeDrawnHtml(made.html) };
		if (!ask.sharedShell) return clean;
		const full = isFullArtboardHtml(clean.html);
		if (full && !alwaysWrap) return clean;
		const inner = full ? extractPageContent(clean.html) : clean.html;
		return {
			...clean,
			html: composeSharedShellArtboard(
				ask.sharedShell,
				ask.target,
				{ layout: ask.layout, size },
				inner
			).html
		};
	};

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function drawSingleOrSplit(
	ask: LayoutAsk,
	tools: DrawTools,
	ctx: {
		size: ReturnType<typeof layoutSize>;
		prompt: string;
		images: Buffer[];
		compare?: (page: unknown, picture: Buffer) => Promise<string | undefined>;
	}
) {
	const { session, browser } = tools;
	const compose = shellComposer(ask, ctx.size, !session.call);
	const tokenCtx = await resolveOverlayDesignTokens(ask);
	const fullPrompt =
		layoutStepPrompt(ctx.prompt, ask.layout, ask, ctx.size) +
		maybeOverlaySkeleton(ask, ctx.size, tokenCtx.themeTokensCss);
	const sourceHtml = ask.fix ?? ask.existingHtml ?? extractEmbeddedHtml(ask.brief).html;
	const splitCtx = {
		size: ctx.size,
		...tokenCtx,
		images: ctx.images,
		compose,
		compare: ctx.compare
	};
	if (shouldSplitDesignDraw(session, fullPrompt.length, sourceHtml))
		return drawSplitLayout(ask, tools, splitCtx);
	const step = {
		stage: ask.layout,
		...(ask.model ? { model: ask.model } : {}),
		prompt: fullPrompt,
		images: ctx.images
	};
	try {
		const artboard = await drawArtboard(session, step, async (made) => {
			const full = compose(made);
			checkArtboard(ask.layout, ctx.size)(full);
			const file = 'step-' + (session.attempts.length + 1) + '-' + ask.layout + '.png';
			await renderedCheck(browser, full, {
				size: ctx.size,
				run: session.run,
				file,
				compare: ctx.compare
			});
		});
		return { ...compose(artboard), size: ctx.size };
	} catch (error) {
		if ((session.splitSections ?? !session.call) && isDesignCallLimitMessage(errorText(error)))
			return drawSplitLayout(ask, tools, splitCtx);
		throw error;
	}
}

/**
 * Draw one layout from its own pictures, or from the request when there are none, then check it as
 * a canvas file and as a picture. `fix` carries what a self-check found in the last drawing.
 */
export async function drawLayout(ask: LayoutAsk, tools: DrawTools) {
	const { root, target, layout, pictures, brief } = ask;
	const { session, browser } = tools;
	const size = layoutSize(pictures, layout);
	const shown = layoutPictures(pictures, layout);
	const own = ask.compare ? layoutReference(pictures, layout) : undefined;
	const fills = own && (await pictureFills(browser, own.bytes, size));
	const reference = own && fills && { bytes: own.bytes, fills };
	const asked = {
		layout,
		size,
		brief,
		fills: fills && largestFills(fills),
		written: ask.sharedShell ? sharedShellTokenPrompt(ask.sharedShell) : undefined
	};
	const prompt = await referencePrompt(root, target, shown, asked);
	const images = await shrunkPictures(browser, shown, {
		run: session.run,
		prefix: 'reference-' + layout
	});
	const compare = reference
		? (_: unknown, picture: Buffer) => referenceFailure(browser, picture, size, reference)
		: undefined;
	return drawSingleOrSplit(ask, tools, { size, prompt, images, compare });
}

/** The canvas names its boards Desktop, Tablet and Phone. */
export const boardName = (layout: string) => layout[0].toUpperCase() + layout.slice(1);

/** Write the drawn layouts into a canvas under `canvasRoot`; paths are told from `root`. */
export function saveArtboards(
	{ root, canvasRoot }: { root: string; canvasRoot: string },
	{ canvas, name }: { canvas: string; name: string },
	drawn: Drawn
) {
	const service = new DesignCanvasService(canvasRoot);
	if (!service.names().includes(canvas)) service.create(canvas, name + ': drawn for review');
	const existing = service.manifest(canvas).artboards.map((a) => a.file);
	return referenceLayouts
		.filter((key) => Boolean(drawn[key]))
		.map((key) => {
			const board = boardName(key);
			const artboard = drawn[key]!;
			const change = { title: artboard.title, html: artboard.html, size: artboard.size };
			const file = existing.includes(board + '.html')
				? service.update(canvas, board, change)
				: service.add(canvas, board, change);
			const size = artboard.size.width + 'x' + artboard.size.height;
			return { name: board, title: artboard.title, size, path: relative(root, file) };
		});
}
