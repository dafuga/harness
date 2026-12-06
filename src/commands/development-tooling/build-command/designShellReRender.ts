// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { DesignCanvasError } from '../../../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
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
import type { DesignProblem } from './designSelfCheck.types';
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

const listRows = z.array(reviewRow);

async function listMatchingReviews(call: DesignTrackerCall, title: string) {
	const [fromCheck, openList, doneList] = await Promise.all([
		call(['check', title, '--json'], trackerCheckAnswers).catch(() => undefined),
		call(['list', '--json']).catch(() => undefined),
		call(['list', '--status', 'done', '--json']).catch(() => undefined)
	]);
	const checked = similarRows.safeParse(parseJson(fromCheck));
	const fromOpen = checked.success ? [...checked.data.open, ...checked.data.ignored] : [];
	const parsedOpen = listRows.safeParse(parseJson(openList));
	const parsedDone = listRows.safeParse(parseJson(doneList));
	const combined = [
		...fromOpen,
		...(parsedOpen.success ? parsedOpen.data : []),
		...(parsedDone.success ? parsedDone.data : [])
	];
	const seen = new Set<string>();
	return combined.filter((r) => {
		if (r.title !== title || seen.has(r.id)) return false;
		seen.add(r.id);
		return true;
	});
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
	for (const row of await listMatchingReviews(call, title)) {
		const raw = parseJson(await call(['show', row.id, '--json']).catch(() => undefined));
		const pinned = pinnedFromItem(raw);
		if (pinned) return pinned;
	}
	return undefined;
}

const layoutFromFile = (file: string): ReferenceLayout | undefined => {
	const match = /(?:^|[/:_.\s-])(desktop|tablet|phone)(?:\.html)?$/i.exec(file.trim());
	const matched = match?.[1]?.toLowerCase();
	if (matched === 'desktop' || matched === 'tablet' || matched === 'phone') return matched;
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
			file: layoutFromFile(b.path) ? b.path : b.name,
			html: await saved.tree.read(b.path)
		}))
	);
}

async function composeAllLayouts(
	run: PageRun,
	shell: SharedHubShell,
	byLayout: Map<ReferenceLayout, string>,
	browser: Browser
): Promise<{ drawn: Drawn; problems: DesignProblem[] }> {
	const drawn: Drawn = {};
	const problems: DesignProblem[] = [];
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
		try {
			checkArtboard(layout, size)(made);
			await renderedCheck(browser, made, {
				size,
				run: run.session.run,
				file: `shell-${layout}.png`
			});
		} catch (error) {
			if (!(error instanceof ExpectedCliError || error instanceof DesignCanvasError)) throw error;
			const artboard = layout[0].toUpperCase() + layout.slice(1);
			problems.push({ artboard, problem: error.message });
		}
		drawn[layout] = { ...made, size };
	}
	return { drawn, problems };
}

const blockedReRender = (
	shell: SharedHubShell,
	drawn: Drawn,
	artboards: DrawnPage['artboards'],
	check: DrawnPage['checks'][number]
): DrawnPage => ({
	sources: { brief: '', pictures: [], sharedShell: shell },
	drawn,
	artboards,
	checks: [check],
	costUsd: 0,
	reason: check.problems.length
		? check.problems.map((p) => `${p.artboard}: ${p.problem}`).join(' | ')
		: undefined
});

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
		const { drawn, problems } = await composeAllLayouts(run, shell, byLayout, browser);
		if (problems.length)
			return blockedReRender(shell, drawn, [], { round: 0, pictures: [], problems });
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
		return blockedReRender(shell, drawn, artboards, check);
	} finally {
		await browser.close();
	}
}
