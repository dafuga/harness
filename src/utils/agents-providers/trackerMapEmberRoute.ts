// @harness-uid u_gs5pnxnxt4
import { classifyTrackerTask } from './classifyTrackerTask';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { ladderFrom } from './parseTrackerModelSpec';
import { parseUnpinned } from './fixedTaskRoute';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerModelSelectionOptions } from './pickTrackerModel.types';
import { hasExplicitModel } from './trackerExplicitModel';

const issueTitle = /^(?:[\w.-]+\/)?[\w.-]+\s*#\d+\s*:/i;
const landingTitle =
	/^(?:PR\s+(?:merge|landing)\b|(?:merge|land)(?:ing)?\s+(?:PRs?\b|pull requests?\b|backlog\b|[\w./-]+#\d+))/i;
const reviewTitle = /^Sol review for [\w.-]+\/[\w.-]+#\d+ at [a-f0-9]{40}$/i;
const modelLine = /^(?:\s*[-*]\s+)?(?:\*\*)?Model(?:\*\*)?:(?:\*\*)?\s*\S/im;
const ember = 'muse-ember-1.1';
const sol = 'gpt-6.2-sol';
const sonnet = 'antigravity-claude-sonnet-5-5';

export function trackerPullLandingWork(title: string) {
	return landingTitle.test(title.replace(issueTitle, '').trim());
}

export function trackerMapWork(item: TrackerModelItem) {
	const { notes, brief } = item;
	const title = item.submittedTitle ?? item.title ?? '';
	return (
		issueTitle.test(title) ||
		trackerPullLandingWork(title) ||
		/\bwayfinder:task\b/i.test([notes, brief].filter(Boolean).join('\n'))
	);
}

function escapeRule(item: TrackerModelItem, keywords: readonly string[], deploying: boolean) {
	if (modelLine.test([item.notes, item.brief].filter(Boolean).join('\n'))) return 'Model line';
	if (item.sensitive) return 'marked sensitive';
	if (deploying) return 'deployment';
	if (item.task_type === 'hard') return 'marked hard';
	const title = (item.submittedTitle ?? item.title ?? '')
		.replace(issueTitle, '')
		.replace(landingTitle, '');
	const text = [title, ...routingHints(item.notes), ...routingHints(item.brief)].join('\n');
	return keywords.find((keyword) => keywordPattern(keyword).test(text));
}

function routingHints(text?: string | null) {
	return (text ?? '')
		.split(/\r?\n/)
		.filter((line) =>
			/^\s*(?:[-*]\s+)?(?:\*\*)?(?:Labels|Routing|Difficulty|Gate|Mode|Requires)(?:\*\*)?:/i.test(
				line
			)
		);
}

function keywordPattern(keyword: string) {
	const words = keyword
		.toLowerCase()
		.split(/[\s-]+/)
		.filter(Boolean);
	const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]+');
	return new RegExp(`\\b${pattern}\\b`, 'i');
}

const admissionReasons = new Map([
	[
		'Muse budget reading is unavailable or stale on this host',
		'Muse budget reading is unavailable or stale on this host'
	],
	['Muse monthly budget exhausted', 'Muse monthly budget exhausted'],
	['This host needs native Muse Code and a private Muse key', 'Muse setup unavailable on this host']
]);

function trackerMapFailureReason(reason?: string | null, outcome?: string | null) {
	if (/\b402\b|billing[_ -]error|insufficient credits/i.test(reason ?? ''))
		return 'billing (HTTP 402)';
	if (trackerMapCodexUnavailable(reason)) return 'provider quota exhausted';
	if (outcome === 'blocked') return 'Ember run blocked';
	const admission = admissionReasons.get(reason ?? '');
	if (admission) return admission;
	if (outcome === 'rejected' || /startup|start failed|failed to start/i.test(reason ?? ''))
		return 'Ember failed to start';
	return 'Ember run failed';
}

function trackerMapCodexUnavailable(reason?: string | null) {
	return /\b429\b|rate[-_ ]limit|quota|usage limit|resource_exhausted|credits exhausted/i.test(
		reason ?? ''
	);
}

export function trackerMapEmberRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	options: TrackerModelSelectionOptions,
	deploying: boolean
) {
	const keywords = options.taskTable?.mapEmberEscapes;
	if (!keywords || hasExplicitModel(item)) return undefined;
	if (isSolReview(item)) return solReview(item, ladder);
	if (!trackerMapWork(item)) return undefined;
	const failed = options.evidence?.failed
		.slice()
		.reverse()
		.find(
			({ model, lost, outcome, reason }) =>
				!lost &&
				(outcome !== 'abandoned' || /start failed|failed to start/i.test(reason ?? '')) &&
				model === ember
		);
	if (failed) return fallbackSelection(item, ladder, options, failed);

	return defaultMapSelection(item, ladder, escapeRule(item, keywords, deploying));
}

function isSolReview(item: TrackerModelItem) {
	return reviewTitle.test(item.submittedTitle ?? item.title ?? '');
}

function defaultMapSelection(item: TrackerModelItem, ladder: TrackerModelRung[], rule?: string) {
	return selection(item, ladder, {
		model: rule ? sol : ember,
		reason: rule ? `escaped: ${rule}` : 'default Ember for Wayfinder and PR landing work'
	});
}

function solReview(item: TrackerModelItem, ladder: TrackerModelRung[]) {
	return selection(item, ladder, { model: sol, reason: 'Sol review required for Ember code' });
}

function fallbackSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ codexExhausted, evidence }: TrackerModelSelectionOptions,
	failed: { reason?: string | null; outcome?: string | null }
) {
	const solUnavailable =
		Boolean(codexExhausted) ||
		evidence?.failed.some(
			({ model, reason }) => model === sol && trackerMapCodexUnavailable(reason)
		);
	return selection(item, ladder, {
		model: solUnavailable ? sonnet : sol,
		reason: `fallback: ${trackerMapFailureReason(failed.reason, failed.outcome)}${solUnavailable ? '; Codex quota exhausted' : ''}`
	});
}

function selection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ model, reason }: { model: string; reason: string }
) {
	return {
		rung: parseUnpinned(`${model}:${model === ember ? 'max' : 'medium'}`, ladder),
		kind: classifyTrackerTask(item),
		reason
	};
}

/** Undefined delegates to normal retry policy. Null ends a spent map fallback. */
export function trackerMapRetry(
	item: TrackerModelItem,
	run: { model: string; failure_reason?: string | null },
	options: TrackerModelSelectionOptions,
	deploying: boolean
) {
	if (![ember, sol, sonnet].includes(run.model)) return undefined;
	const pick = trackerMapEmberRoute(item, ladderFrom(options.cfg), options, deploying);
	if (!pick?.reason.startsWith('fallback:')) return undefined;
	if (run.model === ember) return pick;
	if (
		run.model === sol &&
		pick.rung.model === sonnet &&
		(options.codexExhausted || trackerMapCodexUnavailable(run.failure_reason))
	)
		return pick;
	return null;
}
