// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { pinnedDesignSource } from '../../../utils/projects-sessions/trackerDeliveryReview';
import { trackerCheckAnswers } from './buildTracker';
import type { DesignTrackerCall } from './designReviewPost.types';

const reviewRow = z.object({ id: z.string(), title: z.string() });
const listRows = z.array(reviewRow);
const similarRows = z.object({ open: listRows, ignored: listRows });
const designLinks = z.object({ links: z.array(z.object({ url: z.string() })) });
const reviewItem = z.object({
	id: z.string(),
	project: z.string().nullish(),
	attachments: z.array(z.object({ kind: z.string(), url: z.string().optional() })).optional(),
	planning: z.object({ artifacts: z.record(z.string(), z.unknown()).optional() }).nullish()
});

const parseJson = (raw: string | undefined): unknown => {
	try {
		return raw ? JSON.parse(raw) : undefined;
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

async function listMatchingReviews(call: DesignTrackerCall, title: string) {
	const [fromCheck, openRaw, doneRaw] = await Promise.all([
		call(['check', title, '--json'], trackerCheckAnswers).catch(() => undefined),
		call(['list', '--json']).catch(() => undefined),
		call(['list', '--status', 'done', '--json']).catch(() => undefined)
	]);
	const checked = similarRows.safeParse(parseJson(fromCheck));
	const fromList = (raw: string | undefined) => listRows.safeParse(parseJson(raw)).data ?? [];
	const all = [
		...(checked.success ? [...checked.data.open, ...checked.data.ignored] : []),
		...fromList(openRaw),
		...fromList(doneRaw)
	];
	const seen = new Set<string>();
	return all.filter((r) => r.title === title && !seen.has(r.id) && Boolean(seen.add(r.id)));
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
