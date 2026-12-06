// @harness-uid u_kw7hf3onif
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import {
	canvasManifest,
	designsRoot
} from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import {
	deliveryReviewKind,
	pinnedDesignSource
} from '../../../utils/projects-sessions/trackerDeliveryReview';
import { trackerCheckAnswers } from './buildTracker';
import { readPlanReview } from './planReviewRecord';
import type { DesignTrackerCall } from './designReviewPost.types';
import type {
	ReviewFeedback,
	ReviewItemSnapshot,
	ReviewKind,
	ReviewQuery,
	ReviewedBoard
} from './reviewFeedback.types';

const reviewRow = z.object({ id: z.string(), title: z.string() });
const reviewItem = z.object({
	id: z.string(),
	title: z.string().optional(),
	project: z.string().nullish(),
	resolved: z.union([z.boolean(), z.number()]).optional(),
	needs_daniel: z.union([z.boolean(), z.number()]).optional(),
	answered_by: z.string().nullish(),
	answer: z.string().nullish(),
	question: z.string().nullish(),
	attachments: z.array(z.object({ kind: z.string(), url: z.string().optional() })).optional(),
	planning: z.object({ artifacts: z.record(z.string(), z.unknown()).optional() }).nullish()
});
const similarRows = z.object({ open: z.array(reviewRow), ignored: z.array(reviewRow) });
const designLinks = z.object({ links: z.array(z.object({ url: z.string() })) });

const parseJson = (text: string | undefined): unknown => {
	if (!text) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

/** Keep Daniel's review words unchanged, stripping only the Hub `Request changes\n` prefix if followed by text. */
export function extractReviewWords(answer: string): string {
	const stripped = answer.replace(/^Request changes\r?\n/, '');
	return stripped.trim().length > 0 ? stripped : answer;
}

function isApproval(item: z.infer<typeof reviewItem>, kind: ReviewKind) {
	const trimmed = item.answer?.trim() ?? '';
	if (trimmed === 'Approve') return true;
	return (
		kind === 'plan' &&
		item.answered_by === 'Chief of Staff' &&
		trimmed === 'approved for Daniel (pilot rule)'
	);
}

function pinnedDesign(item: z.infer<typeof reviewItem>) {
	const artifactUrls = (
		designLinks.safeParse(item.planning?.artifacts?.design).data?.links ?? []
	).map((l) => l.url);
	const attachmentUrls = (item.attachments ?? [])
		.filter((a) => a.kind === 'design')
		.map((a) => a.url)
		.reverse();
	for (const url of [...artifactUrls, ...attachmentUrls]) {
		const source = pinnedDesignSource(url);
		if (source) return source;
	}
	return undefined;
}

function isAnsweredReview(item: z.infer<typeof reviewItem>, kind: ReviewKind) {
	const sameProject = !item.project || item.project === 'harness';
	const resolved = item.resolved === true || item.resolved === 1;
	const waiting = item.needs_daniel === true || item.needs_daniel === 1;
	return sameProject && deliveryReviewKind(item.question) === kind && resolved && !waiting;
}

/** Extract non-Approve feedback from a resolved design or plan review item; undefined otherwise. */
export function parseReviewFeedback(
	raw: ReviewItemSnapshot,
	kind: ReviewKind
): ReviewFeedback | undefined {
	const parsed = reviewItem.safeParse(raw);
	if (!parsed.success) return undefined;
	const item = parsed.data;
	if (!isAnsweredReview(item, kind) || !item.answer?.trim() || isApproval(item, kind))
		return undefined;
	const pinned = kind === 'design' ? pinnedDesign(item) : undefined;
	return {
		item: item.id,
		question: item.question!,
		feedback: extractReviewWords(item.answer),
		...(pinned ? { canvas: pinned.name, previousCommit: pinned.commit } : {})
	};
}

/** Inspect a specific item or the page's open review item for non-Approve review comments. */
export async function findReviewFeedback(
	call: DesignTrackerCall,
	query: ReviewQuery
): Promise<ReviewFeedback | undefined> {
	if (query.itemId) {
		const raw = parseJson(await call(['show', query.itemId, '--json']).catch(() => undefined));
		return parseReviewFeedback(raw as ReviewItemSnapshot, query.kind);
	}
	const title = `Review ${query.kind}: ${query.name}`;
	const checked = similarRows.safeParse(
		parseJson(await call(['check', title, '--json'], trackerCheckAnswers).catch(() => undefined))
	);
	if (!checked.success) return undefined;
	for (const row of checked.data.open.filter((entry) => entry.title === title)) {
		const shown = parseJson(await call(['show', row.id, '--json']).catch(() => undefined));
		const feedback = parseReviewFeedback(shown as ReviewItemSnapshot, query.kind);
		if (feedback) return feedback;
	}
	return undefined;
}

/** The tracker item ID from the newest `review.json` saved for a planned page, if any. */
export async function latestPlanReviewItem(
	root: string,
	name: string
): Promise<string | undefined> {
	const base = join('output/build-plans', encodeURIComponent(name));
	const entries = (await readdir(join(root, base)).catch(() => [] as string[])).filter((e) =>
		e.startsWith('run-')
	);
	const dated = await Promise.all(
		entries.map(async (entry) => ({
			folder: join(base, entry),
			mtime: (await stat(join(root, base, entry)).catch(() => undefined))?.mtimeMs ?? 0
		}))
	);
	for (const { folder } of dated.sort((a, b) => b.mtime - a.mtime)) {
		const saved = await readPlanReview(root, folder);
		if (saved?.item) return saved.item;
	}
	return undefined;
}

async function readCanvasBoards(readEntry: (file: string) => Promise<string | undefined>) {
	const raw = await readEntry('canvas.json');
	if (!raw) return undefined;
	const boards: ReviewedBoard[] = [];
	for (const entry of canvasManifest(raw).artboards) {
		const html = await readEntry(entry.file);
		if (html) boards.push({ file: entry.file, html });
	}
	return boards.length ? boards : undefined;
}

async function boardsFromCommit(root: string, canvas: string, commit: string) {
	let tree = await CommitTreeAdapter.open(root, commit).catch(() => undefined);
	if (!tree) {
		await new GitAdapter(root).attempt([
			'fetch',
			'--quiet',
			'origin',
			`design/${canvas}-${commit}`
		]);
		tree = await CommitTreeAdapter.open(root, commit).catch(() => undefined);
	}
	if (!tree) return undefined;
	const prefix = `${designsRoot}/${canvas}/`;
	return readCanvasBoards((file) => tree.read(prefix + file).catch(() => undefined));
}

async function sortedRunDirs(base: string) {
	const entries = (await readdir(base).catch(() => [] as string[])).filter((e) =>
		e.startsWith('run-')
	);
	const dated = await Promise.all(
		entries.map(async (entry) => ({
			dir: join(base, entry),
			mtime: (await stat(join(base, entry)).catch(() => undefined))?.mtimeMs ?? 0
		}))
	);
	return dated.sort((a, b) => b.mtime - a.mtime).map((entry) => entry.dir);
}

async function boardsFromRuns(root: string, name: string, canvas: string) {
	const base = join(root, 'output/design-pages', encodeURIComponent(name));
	for (const dir of await sortedRunDirs(base)) {
		const folder = join(dir, designsRoot, canvas);
		const boards = await readCanvasBoards((file) =>
			readFile(join(folder, file), 'utf8').catch(() => undefined)
		);
		if (boards) return boards;
	}
	return undefined;
}

/** Append Daniel's review comments unchanged to a prompt when reworking a plan. */
export function withReviewFeedback(prompt: string, feedback?: string): string {
	return feedback
		? `${prompt}\n\nReview comments from Daniel (rework the plan to address every comment):\n${feedback}`
		: prompt;
}

/** Read the artboards of a previously reviewed canvas commit, or fall back to its latest run folder. */
export async function readReviewedArtboards(
	root: string,
	{ name, canvas, commit }: { name: string; canvas: string; commit?: string }
): Promise<ReviewedBoard[]> {
	if (commit) {
		const fromCommit = await boardsFromCommit(root, canvas, commit);
		if (fromCommit) return fromCommit;
	}
	return (await boardsFromRuns(root, name, canvas)) ?? [];
}
