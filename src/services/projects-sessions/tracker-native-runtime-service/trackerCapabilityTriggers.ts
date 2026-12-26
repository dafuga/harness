// @harness-uid u_bl6xl2h4a3
import type { TrackerCapabilityTaskLike } from './trackerWorkerCapabilities.types';

const qaSnapshotDirectPattern =
	/\b(?:qa:snapshot(?::(?:save|refresh))?|qa-snapshot|qa-rounds\.json|buildflexity-qa(?!-bot\b))\b/i;
const qaWordPattern = /\bqa\b/i;
const roundsWordPattern = /\brounds?\b/i;
const snapshotOrExportPattern = /\b(?:snapshot|export)\b/i;
const dockerDirectPattern =
	/\b(?:container\s+proof|docker\s+proof|docker[-\s]daemon|docker\s+group\s+access)\b/i;
const dockerNearProofPattern = /\bdocker\b[^.\n]{0,80}\bproof\b/i;
const proofNearContainerPattern = /\bproof\b[^.\n]{0,80}\b(?:docker|container)\b/i;
const workflowPathPattern = /(?:^|[\s(`'"])(\.github\/workflows(?:\/[^\s`'",)]*)?)/i;
const workflowFilePhrasePattern =
	/\b(?:github\s+actions?\s+workflows?|workflow[-\s]+files?\s+(?:changes?|edits?|push|updates?)|(?:edit|update|change|modify|push)\s+(?:a\s+|the\s+)?github\s+workflows?)\b/i;

/** @pure The item text that scopes work to GitHub Actions workflow-file changes, if any. */
export function workflowFileTrigger(item: TrackerCapabilityTaskLike): string | undefined {
	const primary = [item.title, item.submittedTitle, item.brief].filter(Boolean).join('\n');
	const primaryMatch =
		workflowPathPattern.exec(primary)?.[1] ?? workflowFilePhrasePattern.exec(primary)?.[0];
	if (primaryMatch) return primaryMatch;
	return workflowPathPattern.exec(item.notes ?? '')?.[1];
}

/** @pure The item text that asks for Docker daemon proof, if any. */
export function dockerProofTrigger(item: TrackerCapabilityTaskLike): string | undefined {
	const primary = [item.title, item.submittedTitle, item.brief].filter(Boolean).join('\n');
	const match =
		dockerDirectPattern.exec(primary) ??
		dockerNearProofPattern.exec(primary) ??
		proofNearContainerPattern.exec(primary) ??
		dockerDirectPattern.exec(item.notes ?? '');
	return match?.[0];
}

/** @pure The item text that asks for a QA snapshot, if any. */
export function qaSnapshotTrigger(item: TrackerCapabilityTaskLike): string | undefined {
	const primary = [item.title, item.submittedTitle, item.brief].filter(Boolean).join('\n');
	const direct = qaSnapshotDirectPattern.exec(primary);
	if (direct) return direct[0];
	const words = [qaWordPattern, roundsWordPattern, snapshotOrExportPattern].map(
		(pattern) => pattern.exec(primary)?.[0]
	);
	if (words.every(Boolean)) return words.join(' + ');
	return qaSnapshotDirectPattern.exec(item.notes ?? '')?.[0];
}
