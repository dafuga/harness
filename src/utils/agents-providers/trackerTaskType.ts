// @harness-uid u_6owiaffoxw
import {
	classifyTrackerTask,
	floorReasons,
	isExplicitlyHard,
	isHarnessModule,
	isLightClaudeWork,
	sizeOf,
	trackerTaskRoute
} from './classifyTrackerTask';
import type { TrackerModelItem, TrackerTaskType } from './classifyTrackerTask.types';

export const trackerTaskTypes = [
	'coordinator',
	'design',
	'deploy',
	'computer-use',
	'module-job',
	'simple',
	'default',
	'hard'
] as const satisfies readonly TrackerTaskType[];

// A coordinator is named by its role, never by a passing mention of one.
const coordinatorTitle = [
	/\[(?:coordinator|orchestrator|orchestration)\]/i,
	/^\W*(?:chief of staff|coordinator|orchestrator)(?:\s*\([^)]*\))?(?:\s+(?:session|run|agent|duty|role))?\s*(?::|—|–| - |$)/i,
	/:\s+(?:the )?(?:orchestrator|coordinator)\s+(?:-|—|–)\s/i,
	/\borchestrator (?:defines|splits|steers|writes)\b/i,
	/^\W*(?:coordinate|orchestrate|steer|supervise)\b/i,
	/^\W*(?:split the work\b|run (?:the |a )(?:[\w-]+ )?pipeline\b)/i,
	/^\W*write (?:the )?(?:[\w-]+ ){0,2}(?:module|interface|work|worker) contracts?\b/i
];
const coordinatorRole = /\byou are (?:the |a |an )(?:[\w-]+ ){0,2}(?:orchestrator|coordinator)\b/i;
// UI polish and restyling are build work, so they are not listed here.
const designRules = [
	/\[design\]|\bdesign (?:review|pass|fix)\b|\bvisual design\b|\bdesigns only\b/i,
	/\b(?:dashboard|screen) designs\b|\b(?:fable|app) designs\b/i,
	/^\W*(?:[\w-]+ ){0,2}designs?\s*:/i,
	/^\W*(?:mock[ -]?ups?|wireframes?|designs? for|review (?:the )?designs)\b/i,
	/\b(?:design|redesign|build|create|draw|generate|review|revise|prepare)\b[^.!?\n;]*\b(?:mock[ -]?ups?|wireframes?)\b/i,
	/\b(?:design|redesign)\s+(?:the |a |an )?(?:[\w-]+ ){0,3}(?:screens?|ui|dashboard|pages?|views?|layouts?)\b/i
];
// Work that builds, ships or checks an existing design is not design work.
const designFollowUp = /\b(?:implement\w*|release|deploy\w*|verify|commit|click-through)\b/i;
const systemDesign = /\b(?:schema|database|api|protocol|architecture|system design)\b/i;

export const coordinatorRetiredReason =
	'no coordinator sessions, Daniel 1 Dec; module pipeline owner is the single command';

export function isTrackerTaskType(value: unknown): value is TrackerTaskType {
	return trackerTaskTypes.includes(value as TrackerTaskType);
}

/** True when an item is explicitly or implicitly a retired coordinator/orchestrator session. */
export function isCoordinatorTask(
	item: Omit<TrackerModelItem, 'sensitive'> & { sensitive?: unknown }
): boolean {
	return trackerTaskType({ ...item, sensitive: Boolean(item.sensitive) }) === 'coordinator';
}

/** The type set with --kind, otherwise the one the title and brief describe. */
export function trackerTaskType(item: TrackerModelItem): TrackerTaskType {
	if (isTrackerTaskType(item.task_type)) return item.task_type;
	const route = trackerTaskRoute(item);
	if (route === 'live-deploy') return 'deploy';
	if (isCoordinator(item)) return 'coordinator';
	if (route === 'computer-use') return 'computer-use';
	if (isDesign(item.title ?? '')) return 'design';
	return workType(item);
}

// Mockups, visual design and design review. Only the headline counts: this is the costliest
// route, and long titles mention designs in passing.
function isDesign(title: string) {
	const headline = title.split(/\(|\.\s|;\s/)[0];
	if (designFollowUp.test(headline) || systemDesign.test(headline)) return false;
	const parts = [headline, ...headline.split(/:\s+/)];
	return parts.some((part) => designRules.some((rule) => rule.test(part.trim())));
}

function isCoordinator({ title, notes, brief }: TrackerModelItem) {
	return (
		coordinatorTitle.some((rule) => rule.test(title ?? '')) ||
		[title, notes, brief].some((text) => coordinatorRole.test(text ?? ''))
	);
}

function workType(item: TrackerModelItem): TrackerTaskType {
	const kind = classifyTrackerTask(item);
	if (kind === 'hard' || isExplicitlyHard(item)) return 'hard';
	if (isHarnessModule(item)) return 'module-job';
	const light = !floorReasons(item).length && isLightClaudeWork(item, kind, sizeOf(item));
	return light ? 'simple' : 'default';
}
