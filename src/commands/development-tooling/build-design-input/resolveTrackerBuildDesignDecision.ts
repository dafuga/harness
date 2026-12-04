// @harness-uid u_5o4fw4qyxo
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
	deliveryReviewKind,
	pinnedDesignSource
} from '../../../utils/projects-sessions/trackerDeliveryReview';
import type { BuildDesignDecision } from './readApprovedBuildDesign.types';

const trackerRecord = z.object({
	id: z.string(),
	resolved: z.literal(true),
	needs_daniel: z.literal(false),
	answered_by: z.enum(['Daniel', 'Daniel via Hub']),
	answer: z.string(),
	question: z.string(),
	repo: z.string().nullish(),
	project: z.string().nullish(),
	attachments: z.array(
		z.object({ kind: z.string(), url: z.string().optional(), repo: z.string().optional() })
	),
	planning: z.object({ artifacts: z.record(z.string(), z.unknown()) })
});

const repository = 'dafuga/harness';
const artifactLinks = z.object({ links: z.array(z.object({ url: z.string() })) });

// This existing review used a custom question. Its recorded answer approved these specific boards.
const listsReview = {
	item: 'rkvbena0rh',
	revision: 'b465618725422f5828e2f18d71eadddf819ce6b6',
	question:
		'Live lists are designed (28 new screens): an agent session can keep a list, such as the block producer approvals, up to date on web, Mac and iPhone. Approve the designs, and which kind of refresh should be built first?',
	answer:
		"Daniel 1 Dec 14:4x Lisbon after seeing 7 of the screens: 'Design. Okay. They look okay.' -> designs APPROVED. He did not pick the refresh kind; CoS applies the recommended default: build script refresh first (no AI tokens); agent refresh later, with its own decision then. Daniel can still change this."
};

function matchesReview(artifact: unknown, url: string, question: string, legacy: boolean) {
	const parsed = artifactLinks.safeParse(artifact);
	if (!parsed.success) return false;
	const canvases = new Set(parsed.data.links.map((link) => link.url).filter(pinnedDesignSource));
	if (canvases.size !== 1 || !canvases.has(url)) return false;
	if (legacy) return true;
	if (deliveryReviewKind(question) !== 'design') return false;
	const version = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	return question === `Review the design (${version})?`;
}

function isListsApproval(record: z.infer<typeof trackerRecord>, revision: string, canvas: string) {
	return (
		record.id === listsReview.item &&
		revision === listsReview.revision &&
		canvas === 'lists' &&
		record.question === listsReview.question &&
		record.answer === listsReview.answer
	);
}

function designAttachment(record: z.infer<typeof trackerRecord>) {
	if (record.project && record.project !== 'harness') return null;
	if (record.repo && record.repo.toLowerCase() !== repository) return null;
	if (record.attachments.some((file) => file.repo && file.repo.toLowerCase() !== repository))
		return null;
	const designs = record.attachments.filter((file) => file.kind === 'design');
	return designs.length === 1 ? designs[0].url : null;
}

/** Normalize a trusted tracker show result. Unresolved, stale and ambiguous decisions return null. */
export async function resolveTrackerBuildDesignDecision(
	item: string,
	readTrackerItem: (id: string) => unknown
): Promise<BuildDesignDecision | null> {
	const parsed = trackerRecord.safeParse(await readTrackerItem(item));
	if (!parsed.success || parsed.data.id !== item) return null;
	const record = parsed.data;
	const url = designAttachment(record);
	if (!url) return null;
	const source = pinnedDesignSource(url);
	if (source?.repo !== repository) return null;
	const legacy = isListsApproval(record, source.commit, source.name);
	if (!legacy && record.answer !== 'Approve') return null;
	const artifacts = record.planning.artifacts;
	if (
		![artifacts.design, artifacts.detail].some((artifact) =>
			matchesReview(artifact, url, record.question, legacy)
		)
	)
		return null;
	return { item, decision: 'approved', revision: source.commit, canvas: source.name };
}
