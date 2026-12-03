import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { storedTrackerAttachments } from '../../../utils/projects-sessions/storedTrackerAttachments';
import { trackerAttachmentLimits } from '../../../utils/projects-sessions/trackerAttachmentLimits';
import { trackerAttachments } from '../../../utils/projects-sessions/trackerAttachments';
import {
	deliveryReviewKind,
	pinnedDesignSource
} from '../../../utils/projects-sessions/trackerDeliveryReview';
import {
	encodeTrackerArtifact,
	trackerPlanning
} from '../../../utils/projects-sessions/trackerPlanning';
import type { TrackerArtifact } from '../../../utils/projects-sessions/trackerPlanning.types';
import {
	trackerReviewQuestion,
	readyTrackerReview
} from '../tracker-local-api-service/readyTrackerReview';
import type { TrackerBuildJobKind } from '../tracker-machine-service/trackerLaunchPlacement.types';
import type { TrackerBuildJobDecision } from './trackerBuildReview.types';
import { trackerBuildApproval } from './trackerBuildJobWire';

const changePrefix = 'Request changes\n';

export function trackerBuildReview(item: TrackerItemRow): TrackerBuildJobDecision | undefined {
	const { question, task_type, kind, resolved, needs_daniel, answered_by, status } = item;
	const type = deliveryReviewKind(question);
	if (
		!type ||
		task_type !== 'build' ||
		kind !== 'task' ||
		!resolved ||
		needs_daniel ||
		!['open', 'in_progress'].includes(status ?? '') ||
		!/^(?:Daniel|Daniel via Hub)$/i.test(answered_by ?? '')
	)
		return;
	const clocks = JSON.parse(item.clocks) as Record<string, string>;
	const vote = clocks.answered_at;
	if (!vote || clocks.answer !== vote || vote <= (clocks.question ?? '')) return;
	const stage = type === 'plan' ? 'design' : matchingDesignStage(item);
	if (!stage) return;
	const source = trackerPlanning(item).artifacts;
	const input = source[stage];
	const designArtifact = source[type === 'design' ? stage : 'detail'];
	const design = canvasSource(designArtifact);
	const raw = item[`planning_artifact_${stage}`];
	if (!design || !designArtifact || !raw || question !== trackerReviewQuestion(type, raw)) return;
	const approval = trackerBuildApproval.safeParse({
		item: item.id,
		project: item.project ?? item.agent,
		page: singlePage(designArtifact),
		question,
		design,
		input
	});
	if (!approval.success) return;
	const action = reviewAction(item, type, vote === clocks.answer_option);
	return action && { ...approval.data, vote, designArtifact, stage, ...action };
}

function matchingDesignStage(item: TrackerItemRow) {
	return (['design', 'detail'] as const).find((stage) => {
		const raw = item[`planning_artifact_${stage}`];
		return raw && item.question === trackerReviewQuestion('design', raw);
	});
}

function singlePage(artifact: TrackerArtifact) {
	return artifact.pages?.length === 1 ? artifact.pages[0].name : undefined;
}

export function canvasSource(artifact: TrackerArtifact | undefined) {
	const sources = new Map<string, NonNullable<ReturnType<typeof pinnedDesignSource>>>();
	for (const { url } of artifact?.links ?? []) {
		const source = pinnedDesignSource(url);
		if (source) sources.set(url, source);
	}
	return sources.size === 1 ? sources.values().next().value : undefined;
}

function reviewAction(item: TrackerItemRow, type: 'design' | 'plan', freshOption: boolean) {
	const { answer, answer_option } = item;
	if (freshOption && answer_option === '1' && answer === 'Approve') {
		const kind: TrackerBuildJobKind = type === 'plan' ? 'build' : 'plan';
		return { kind };
	}
	const feedback = answer?.startsWith(changePrefix) ? answer.slice(changePrefix.length) : undefined;
	if (!feedback?.trim() || feedback.length > 2_000) return;
	const kind = type === 'design' ? 'design-change' : 'return-design';
	return { kind, feedback } as const;
}

export function returnToDesign(item: TrackerItemRow, decision: TrackerBuildJobDecision) {
	const artifact = {
		...decision.designArtifact,
		summary: 'Design reopened after plan feedback (' + decision.vote + ').'
	};
	const detail = encodeTrackerArtifact(artifact);
	return {
		...readyTrackerReview(item, 'detail', detail),
		planning_artifact_detail: detail,
		planning_artifact_design: null,
		'note+': 'Plan review returned to design: ' + decision.feedback
	};
}

export function buildJobDelivery(
	item: TrackerItemRow,
	decision: TrackerBuildJobDecision,
	output: TrackerArtifact
) {
	const stage =
		decision.kind === 'plan' ? 'design' : decision.kind === 'design-change' ? 'detail' : 'build';
	const raw = encodeTrackerArtifact(output);
	const review = readyTrackerReview(item, stage, raw);
	if (stage !== 'build' && !('question' in review)) return;
	if (stage === 'detail' && !canvasSource(output)) return;
	if (stage === 'design' && canvasSource(output)) return;
	return {
		...review,
		...(stage === 'build' && {
			question: null,
			options: null,
			attachments: null,
			attachment_docs: null
		}),
		...(stage === 'design' && {
			planning_artifact_detail: encodeTrackerArtifact(decision.designArtifact)
		}),
		...(stage === 'detail' && { planning_artifact_design: null }),
		[`planning_artifact_${stage}`]: raw
	};
}

export function buildJobFailure(item: TrackerItemRow, message: string) {
	const title = 'Tracker job status';
	const status = storedTrackerAttachments([{ kind: 'doc', title, markdown: message }]);
	const additions = trackerAttachments(status.attachments);
	let bytes = additions[0].bytes;
	const retained = trackerAttachments(item.attachments)
		.filter((attachment) => attachment.title !== title)
		.slice(0, trackerAttachmentLimits.count - 1)
		.filter((attachment) => {
			if (bytes + attachment.bytes > trackerAttachmentLimits.askBytes) return false;
			bytes += attachment.bytes;
			return true;
		});
	const documents = JSON.parse(item.attachment_docs ?? '{}') as Record<string, string>;
	return {
		attachments: JSON.stringify([...additions, ...retained]),
		attachment_docs: JSON.stringify({
			...JSON.parse(status.attachment_docs ?? '{}'),
			...Object.fromEntries(
				retained
					.filter(({ id }) => Object.hasOwn(documents, id))
					.map(({ id }) => [id, documents[id]])
			)
		})
	};
}
