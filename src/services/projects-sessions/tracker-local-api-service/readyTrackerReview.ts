// @harness-uid u_4n2r75wflw
import { createHash } from 'node:crypto';
import { trackerAttachmentLimits as limits } from '../../../utils/projects-sessions/trackerAttachmentLimits';
import { storedTrackerAttachments } from '../../../utils/projects-sessions/storedTrackerAttachments';
import {
	deliveryReviewKind,
	pinnedDesignSource
} from '../../../utils/projects-sessions/trackerDeliveryReview';
import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type {
	TrackerArtifact,
	TrackerStage
} from '../../../utils/projects-sessions/trackerPlanning.types';

const options = [
	{ label: 'Approve', effect: 'Records approval for this version.', recommended: true },
	{ label: 'Request changes', effect: 'Returns feedback on this item.' }
];

/** A newly published review artifact raises a decision as part of the same item write. */
export function readyTrackerReview(
	item: TrackerItemRow,
	stage: TrackerStage,
	artifact: string | null
) {
	if (
		!artifact ||
		(stage !== 'detail' && stage !== 'design') ||
		(item.kind !== 'task' && item.kind !== 'plan') ||
		item.next_step ||
		Boolean(Number(item.sensitive)) ||
		item.status === 'done' ||
		item.status === 'ignored' ||
		(item.needs_daniel && !item.resolved && !deliveryReviewKind(item.question))
	)
		return {};

	const delivery = JSON.parse(artifact) as TrackerArtifact;
	const designs = [
		...new Set(delivery.links?.map((link) => link.url).filter(pinnedDesignSource))
	].slice(0, limits.count - 1);
	const kind = designs.length ? 'design' : 'plan';
	const attachments = designs.length
		? designs.map((url) => ({
				kind: 'design',
				title: pinnedDesignSource(url)?.name ?? 'Design canvas',
				url
			}))
		: item.kind === 'plan' && delivery.summary
			? [{ kind: 'doc', title: 'Plan', markdown: planMarkdown(delivery) }]
			: [];
	if (!attachments.length) return {};
	const version = createHash('sha256').update(artifact).digest('hex').slice(0, 12);
	const question = `Review the ${kind} (${version})?`;
	if (item[`planning_artifact_${stage}`] === artifact && item.question === question) return {};
	return {
		question,
		needs_daniel: 1,
		resolved: 0,
		options: JSON.stringify(options),
		confirm: null,
		answer_option: null,
		// Publishing a ready deliverable is the release for this generated decision.
		chief_review: null,
		chief_answer: null,
		...(item.chief_answer && { answer: null, answered_at: null, answered_by: null }),
		...storedTrackerAttachments(attachments)
	};
}

function planMarkdown(artifact: TrackerArtifact): string {
	const sections = (artifact.pages ?? []).map(({ name, states, links }) =>
		[
			`## ${name}`,
			...Object.entries(states ?? {}).map(([state, text]) => `- **${state}**: ${text}`),
			...(links ?? []).map(({ label, url }) => `- [${label}](${url})`)
		].join('\n')
	);
	return [
		'# Plan',
		artifact.summary,
		...sections,
		...(artifact.links ?? []).map(({ label, url }) => `- [${label}](${url})`)
	].join('\n\n');
}
