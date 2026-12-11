// @harness-uid u_gegpvyeolm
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
const deliveryStage = { plan: 'design', 'design-change': 'detail', build: 'build' } as const;

export function trackerBuildReview(item: TrackerItemRow): TrackerBuildJobDecision | undefined {
	const type = buildReviewType(item);
	const vote = buildReviewVote(item);
	if (!type || !vote) return undefined;
	const stage = type === 'plan' ? matchingPlanStage(item) : matchingDesignStage(item);
	if (!stage) return undefined;
	const source = trackerPlanning(item).artifacts;
	const designArtifact = source[type === 'design' ? stage : 'detail'];
	if (!designArtifact) return undefined;
	const approval = trackerBuildApproval.safeParse({
		item: item.id,
		project: item.project ?? item.agent,
		page: singlePage(designArtifact),
		question: item.question,
		design: canvasSource(designArtifact),
		input: source[stage]
	});
	if (!approval.success) return undefined;
	const action = reviewAction(item, type, vote.freshOption);
	return action && { ...approval.data, vote: vote.id, designArtifact, stage, ...action };
}

function buildReviewType(item: TrackerItemRow) {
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
		return undefined;
	return type;
}

function buildReviewVote(item: TrackerItemRow) {
	const clocks = JSON.parse(item.clocks) as Record<string, string>;
	const vote = clocks.answered_at;
	if (!vote || clocks.answer !== vote || vote <= (clocks.question ?? '')) return undefined;
	return { id: vote, freshOption: vote === clocks.answer_option };
}

function matchingDesignStage(item: TrackerItemRow) {
	return (['design', 'detail'] as const).find((stage) => {
		const raw = item[`planning_artifact_${stage}`];
		return raw && item.question === trackerReviewQuestion('design', raw);
	});
}

function matchingPlanStage(item: TrackerItemRow) {
	const raw = item.planning_artifact_design;
	return raw && item.question === trackerReviewQuestion('plan', raw) ? 'design' : undefined;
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
	if (!answer?.startsWith(changePrefix)) return undefined;
	const feedback = answer.slice(changePrefix.length);
	if (!feedback.trim() || feedback.length > 2_000) return undefined;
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
	if (decision.kind === 'return-design') return undefined;
	const stage = deliveryStage[decision.kind];
	const raw = encodeTrackerArtifact(output);
	const review = readyTrackerReview(item, stage, raw);
	if (!isReviewableStage(stage, output, review)) return undefined;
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

function isReviewableStage(
	stage: (typeof deliveryStage)[keyof typeof deliveryStage],
	output: TrackerArtifact,
	review: ReturnType<typeof readyTrackerReview>
) {
	if (stage === 'build') return true;
	return 'question' in review && Boolean(canvasSource(output)) === (stage === 'detail');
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
