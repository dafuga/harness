// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { pinnedDesignSource } from '../../../utils/projects-sessions/trackerDeliveryReview';
import { trackerCheckAnswers } from './buildTracker';
import { savedPageDesign } from './designDrawSources';
import { saveArtboards } from './designFromReferences';
import type { Drawn } from './designFromReferences.types';
import type { DrawnPage, PageRun } from './designPageDraw.types';
import { checkArtboard, presetSizes, referenceLayouts } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { renderedCheck } from './designReferenceRender';
import type { DesignTrackerCall } from './designReviewPost.types';
import { selfCheck } from './designSelfCheck';
import {
	composeSharedShellArtboard,
	extractPageContent,
	loadSharedShell,
	usesHubShell
} from './designSharedShell';
import type { SharedHubShell } from './designSharedShell.types';
import { readReviewedArtboards } from './reviewFeedback';

const reviewRow = z.object({ id: z.string(), title: z.string() });
const similarRows = z.object({ open: z.array(reviewRow), ignored: z.array(reviewRow) });
const reviewItem = z.object({
	id: z.string(),
	project: z.string().nullish(),
	attachments: z.array(z.object({ kind: z.string(), url: z.string().optional() })).optional(),
	planning: z.object({ artifacts: z.record(z.string(), z.unknown()).optional() }).nullish()
});
const designLinks = z.object({ links: z.array(z.object({ url: z.string() })) });

const parseJson = (raw: string | undefined): unknown => {
	if (!raw) return undefined;
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
};

const itemDesignUrls = (item: z.output<typeof reviewItem>): string[] => {
	const links = designLinks.safeParse(item.planning?.artifacts?.design).data?.links ?? [];
	const attached = (item.attachments ?? []).filter((a) => a.kind === 'design').map((a) => a.url);
	return [...links.map((l) => l.url), ...attached.reverse()].filter((u): u is string => Boolean(u));
};

function pinnedFromItem(raw: unknown) {
	const parsed = reviewItem.safeParse(raw);
	if (!parsed.success) return undefined;
	const { id, project } = parsed.data;
	if (project && project !== 'harness') return undefined;
	for (const url of itemDesignUrls(parsed.data)) {
		const source = pinnedDesignSource(url);
		if (source) return { item: id, canvas: source.name, previousCommit: source.commit };
	}
	return undefined;
}

/** Find the pinned design review canvas and commit for `name` (or `itemId`), even when approved. */
export async function findPinnedDesignReview(
	call: DesignTrackerCall,
	name: string,
	itemId?: string
): Promise<{ item: string; canvas: string; previousCommit: string } | undefined> {
	if (itemId) {
		const raw = parseJson(await call(['show', itemId, '--json']).catch(() => undefined));
		return pinnedFromItem(raw);
	}
	const title = `Review design: ${name}`;
	const checked = similarRows.safeParse(
		parseJson(await call(['check', title, '--json'], trackerCheckAnswers).catch(() => undefined))
	);
	if (!checked.success) return undefined;
	for (const row of checked.data.open.filter((entry) => entry.title === title)) {
		const raw = parseJson(await call(['show', row.id, '--json']).catch(() => undefined));
		const pinned = pinnedFromItem(raw);
		if (pinned) return pinned;
	}
	return undefined;
}

const layoutFromFile = (file: string): ReferenceLayout | undefined => {
	const name = file.replace(/\.html$/i, '').toLowerCase();
	if (name === 'desktop' || name === 'tablet' || name === 'phone') return name;
	return undefined;
};

const boardTitle = (html: string, fallback: string) =>
	/<title>([^<]+)<\/title>/i.exec(html)?.[1]?.trim() ?? fallback;

async function existingBoards(run: PageRun) {
	if (run.rework?.canvas) {
		const boards = await readReviewedArtboards(run.root, {
			name: run.name,
			canvas: run.rework.canvas,
			commit: run.rework.previousCommit
		});
		if (boards.length) return boards;
	}
	const saved = await savedPageDesign(run.root, run.name);
	if (!saved) return [];
	return Promise.all(
		saved.artboards.map(async (b) => ({
			file: b.name + '.html',
			html: await saved.tree.read(b.path)
		}))
	);
}

async function composeAllLayouts(
	run: PageRun,
	shell: SharedHubShell,
	byLayout: Map<ReferenceLayout, string>,
	browser: Browser
): Promise<Drawn> {
	const drawn: Drawn = {};
	for (const layout of referenceLayouts) {
		const existing = byLayout.get(layout);
		if (!existing) continue;
		const size = artboardSize(existing) ?? presetSizes[layout];
		const title = boardTitle(existing, `${run.name}: ${layout}`);
		const html = composeSharedShellArtboard(
			shell,
			run.name,
			{ layout, size },
			extractPageContent(existing)
		).html;
		const made = { title, html };
		checkArtboard(layout, size)(made);
		await renderedCheck(browser, made, { size, run: run.session.run, file: `shell-${layout}.png` });
		drawn[layout] = { ...made, size };
	}
	return drawn;
}

/** Re-render only the shared Hub shell around existing page artboards without altering content. */
export async function reRenderSharedShell(run: PageRun): Promise<DrawnPage> {
	if (!usesHubShell(run.name))
		throw new ExpectedCliError(run.name + ' does not use the shared Harness Hub shell.');
	const byLayout = new Map<ReferenceLayout, string>();
	for (const b of await existingBoards(run)) {
		const layout = layoutFromFile(b.file);
		if (layout) byLayout.set(layout, b.html);
	}
	if (!byLayout.size)
		throw new ExpectedCliError(`No existing artboards found for ${run.name} to re-render.`);
	const shell = await loadSharedShell(run.root);
	const browser = await (await loadChromium(run.root)).launch();
	try {
		const drawn = await composeAllLayouts(run, shell, byLayout, browser);
		const artboards = saveArtboards(
			{ root: run.root, canvasRoot: run.session.run },
			{ canvas: run.canvas, name: run.name },
			drawn
		);
		const check = await selfCheck({
			session: run.session,
			browser,
			root: run.root,
			service: new DesignCanvasService(run.session.run),
			canvas: run.canvas,
			target: 'the page ' + run.name,
			round: 0,
			hasReferences: false
		});
		const reason = check.problems.length
			? check.problems.map((p) => `${p.artboard}: ${p.problem}`).join(' | ')
			: undefined;
		return {
			sources: { brief: '', pictures: [], sharedShell: shell },
			drawn,
			artboards,
			checks: [check],
			costUsd: 0,
			reason
		};
	} finally {
		await browser.close();
	}
}
