// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerItemReadError } from '../../../repositories/projects-sessions/tracker-item-read-repository/TrackerItemReadError';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerHostTarget, TrackerLaunchLimits } from './trackerHostLaunch.types';
import { floorReasons, projectOf } from '../../../utils/agents-providers/classifyTrackerTask';
import { mockModePlanningRule } from '../../../utils/agents-providers/mockModePlanningRule';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import { trackerAskOptionsRule } from './trackerAskOptionsRule';
import { trackerAutomationBrowserRule } from './trackerAutomationBrowserRule';
import { trackerBriefNotes } from './trackerBriefNotes';
import { trackerBriefSections } from './trackerBriefSections';
import { trackerComputerHygieneRule } from './trackerComputerHygieneRule';
import { trackerDoneProofRule } from './trackerDoneProofRule';
import { trackerSecretSafetyRule } from './trackerSecretSafetyRule';
import { needsQueueFixRule, trackerQueueFixRule } from './trackerQueueFixRule';
import { trackerCpuBudgetRule } from '../../../utils/projects-sessions/trackerCpuBudget';
import { trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import { trackerContextLimits } from './trackerHandoffTarget';
import { buildFlexityIssueHandling } from '../tracker-adapter-poll-service/githubIntakeRecord';

function trackerLaunchRules(soft: number, hard: number) {
	const handoffK = `${Math.round(soft / 1000)}k`;
	return [
		'Never merge into a Greymass repository (stop at PR). For other repos, work on a branch and open a PR; merge only if Daniel authorized it or standing authorization for Harness PRs covers it. Never deploy to Greymass. BuildFlexity preprod and production require Daniel’s direct approval. Production deploys/promotions require Daniel’s explicit approval.',
		'Outgoing messages/emails/posts on Daniel’s behalf must use `tracker draft create <file.json>` (Daniel approves the exact draft by tapping Send in Chief of Staff chat). Before raising a problem or asking Daniel, run `tracker check "<topic>"`; reuse existing items and if ignored, do not raise it again.',
		'If a file, credential or tool your task needs is missing or fails silently, run `tracker alert <id> "environment: …"` then `tracker block`.',
		'',
		'## Tests',
		'Add or update relevant tests and run them before tracker done. Run only the tests relevant to your change: focused unit and E2E tests for changed modules and their dependents, plus typecheck and lint the changed files. Reuse GitHub CI results when available; run the full suite once per combined release.',
		'Portable CPU-heavy suites: `tracker host-work ssh auto -- <command>`. Host-bound heavy suites: `harness resources run --heavy-test -- <command>`.',
		'',
		'## Broken in-house commands',
		'If a Harness or tracker command your work needs (factory commands included) has a bug, fix the command yourself (fix commands, not outputs) unless another live item already owns that exact fix: check with `tracker check "<topic>"`. Test the fix, land it as above, record it on your item, then rerun the command. Do not block on the bug or hand-edit what the command should produce.',
		'',
		'## Keep context small',
		`Hand off with a checkpoint note when most of what's loaded no longer matters for the next step, or at ${handoffK} active context tokens as a backstop (${hard.toLocaleString('en-US')} hard stop for non-interactive Gemini). Re-reading a large stale context each turn is the main token cost; don't paste full logs or transcripts. Start from this brief and \`tracker show <id>\` (never full history, \`--json\` dumps, or prior transcripts).`,
		'Coordinators: read `.codex/skills/harness-coordinator/SKILL.md` (not the full UI `SKILL.md`) and keep state in concise tracker notes rather than chat.'
	].join('\n');
}

const remoteWorkRule = [
	'## Work on another computer',
	'Wrap remote checks/builds in `tracker host-work ssh <computer> -- ssh <host> <command>` and Colima proofs in `tracker host-work colima <computer> -- ssh <host> <proof-script>` (with task-owned teardown).'
].join('\n');

const videoRule = [
	'## Video evidence',
	'If the task asks for a video, deliver a screen recording of the real app, extract/inspect key frames, and list the timestamp of each extracted frame with what it shows.'
].join('\n');

const section = (on: boolean, text: string) => on && `${text}\n`;

export function formatTrackerHostBrief(
	item: TrackerItem,
	completion: string,
	options: { recovery?: boolean; cpuBudget?: number; launch?: string; node?: string } = {}
): string {
	const { recovery = false, cpuBudget, launch, node } = options;
	const id = item.id.slice(0, 6);
	const risks = floorReasons(item);
	const sections = trackerBriefSections(item, node);
	const { soft, hard } = trackerContextLimits(item.context_limit);
	return [
		trackerSecretSafetyRule,
		'',
		trackerComputerHygieneRule,
		'',
		trackerAskOptionsRule,
		'',
		section(sections.automationChrome, trackerAutomationBrowserRule),
		section(sections.remoteWork, remoteWorkRule),
		trackerLaunchRules(soft, hard),
		[item.project, item.agent].some((name) => /^buildflexity(?:-app)?$/i.test(name ?? '')) &&
			`\n${buildFlexityIssueHandling}\n`,
		'',
		section(sections.video, videoRule),
		section(sections.mockMode, `## Mock mode for costly app tests\n${mockModePlanningRule}`),
		`# ${item.title}`,
		'',
		`Tracker item ${id} (full ID ${item.id}).`,
		'',
		cpuBudget && trackerCpuBudgetRule(cpuBudget),
		trackerCheckRules(item, id),
		risks.length > 0 &&
			`Handle with care: ${risks.join(', ')}. Keep credentials out of output and obtain Daniel’s approval before anything irreversible.`,
		launch,
		[item.project, item.agent].some((name) => /^buildflexity(?:-app)?$/i.test(name ?? '')) &&
			"BuildFlexity issue updates: follow `gh-issue-iteration-loop` in Codex or `bf-reporter-thread-updates` in Claude. Keep the reporter's original Slack thread updated through the QA bot and ask for a ✅ when the reporter needs to approve.",
		item.adapter_instructions && `## Source instructions\n\n${item.adapter_instructions}`,
		item.notes && `## Task\n\n${item.notes.slice(0, 32000)}`,
		...trackerBriefNotes(item, recovery),
		recovery && trackerOpenQuestion(item),
		trackerAnswerBrief(item),
		`Start by running \`tracker start ${id}\`.`,
		...trackerPlanningLines(item.stage, id),
		'Keep working through verification. Pause when the task is done, a true blocker prevents further work, or you file a context checkpoint.',
		`To hand off (at ${soft.toLocaleString('en-US')} active context tokens at the latest), run tracker note ${id} with a note starting "${trackerContextCheckpointPrefix}". Include the exact worktree, branch, completed work, pending checks and next step. Leave the item in progress and pause/exit cleanly. Tracker will continue the same item with the same model in a fresh session.`,
		'',
		completion,
		'',
		trackerDoneProofRule
	]
		.filter((line) => line !== null && line !== undefined && line !== false)
		.join('\n');
}
function trackerCheckRules(item: TrackerItem, _id: string): string | false {
	const rules = [
		item.agent === 'harness' &&
			'Run `harness test units` on the committed branch to test changes since its last passing commit. Run `harness test units --full` for all units. Record the pinned result on the tracker item.',
		needsQueueFixRule(item) && `\n${trackerQueueFixRule}\n`
	].filter(Boolean);
	return rules.length > 0 && rules.join('\n');
}

function trackerPlanningLines(stage: TrackerItem['stage'], id: string): string[] {
	const current = stage ?? 'idea';
	return [
		'',
		'## Planning stages',
		`Current planning stage: ${current}`,
		'For a new feature, resume at its current stage and review its saved artifacts. Follow these steps in order, honoring the item scope and required approvals. For work without pages, document the behavior and applicable states.',
		`1. Idea: save a one-paragraph idea with \`tracker artifact ${id} idea <file>\`, then run \`tracker stage ${id} detail\`.`,
		`2. Detailed idea: describe the feature and save at least two main-page designs when there are that many with \`tracker artifact ${id} detail <file>\`, then run \`tracker stage ${id} design\`.`,
		`3. Full design: design every page and its applicable states (empty, loading, error and filled). Save the design links and state descriptions with \`tracker artifact ${id} design <file>\`, then run \`tracker stage ${id} build\` after required review.`,
		`4. Implementation: build only at this stage and save the PR and verification evidence with \`tracker artifact ${id} build <file>\` before closing the item.`,
		'Artifact files use Tracker planning JSON.',
		''
	];
}

function trackerOpenQuestion(item: TrackerItem) {
	if (!isTrackerAwaitingAnswer(item)) return undefined;
	return 'An unanswered Tracker question remains open. Continue independent work and preserve any approval gates.';
}

function trackerAnswerBrief(item: TrackerItem) {
	if (item.chief_answered)
		return `A Chief of Staff answer is recorded. Read it with \`tracker review ${item.id}\` and continue as directed.`;
	if (!item.resolved || item.needs_daniel || !item.answered_at) return undefined;
	return 'A Tracker answer is recorded. Read the current answer on the item and continue as directed. Handle credentials through the approved private path.';
}

/** Resolve a full or abbreviated parent without preventing a launch for a missing reference. */
function trackerBriefParent(
	store: TrackerPersistenceService,
	item: TrackerItem,
	run: TrackerRunReceipt
) {
	if (!item.parent || run.launch_source === 'due') return undefined;
	try {
		const parent = new TrackerItemReadRepository(store.database).resolve(item.parent);
		return `## Parent\n\n${parent.kind} ${parent.id}: ${sanitizeTrackerText(parent.title ?? '')}\n${sanitizeTrackerText(parent.notes ?? '').slice(0, 1200)}\nRead the full parent with \`tracker show ${parent.id}\`.`;
	} catch (error) {
		if (error instanceof TrackerItemReadError)
			return `Parent reference: ${item.parent} (unresolved).`;
		throw error;
	}
}

/** The run's real clock: when it started, its due time and the dispatcher's caps. */
export function trackerLaunchClock(
	startedAt: number,
	due: string | null | undefined,
	{ maxRunMinutes = 480, stallMinutes = 45 }: TrackerLaunchLimits = {}
) {
	return `Started ${new Date(startedAt).toISOString()}.${due ? ' Due ' + due + '.' : ''} The run ends at ${maxRunMinutes} min; stalls over ${stallMinutes} min past the due time are stopped.`;
}

export function trackerLaunchContext(
	store: TrackerPersistenceService,
	item: TrackerItem,
	run: TrackerRunReceipt,
	{
		route,
		now = Date.now(),
		limits
	}: { route: TrackerHostTarget; now?: number; limits?: TrackerLaunchLimits }
) {
	const history = new TrackerRunReadRepository(store.database, store.node).list({
		itemId: item.id
	});
	const parent = trackerBriefParent(store, item, run);
	const earlier = history.filter(
		(entry) =>
			entry.state === 'finished' &&
			(entry.node === run.node
				? entry.id < run.id
				: (entry.ended_at ?? entry.queued_at ?? 0) <= run.queued_at)
	);
	const lines = [
		`Run ${run.id}, attempt ${run.attempt} on ${run.node}. Rung: ${run.rung}. Model: ${run.model}${run.effort ? ' ' + run.effort : ''}.`,
		`Project: ${projectOf(item) ?? '(none)'}. ${'repo' in route ? 'Source repo: ' + route.repo : 'Working directory: ' + route.workdir}.`,
		trackerLaunchClock(now, item.due, limits)
	];
	if (earlier.length) {
		lines.push(
			'## Earlier attempts',
			...earlier
				.slice(-10)
				.map(
					(entry) =>
						`- run ${entry.id} on ${entry.node} (${entry.rung}): ${entry.outcome ?? 'finished'}${entry.failure_reason ? ' (' + sanitizeTrackerText(entry.failure_reason).slice(0, 240) + ')' : ''}`
				),
			`Check earlier attempts for branches, uncommitted changes and open PRs. Continue sound work. List the full run history with \`tracker runs --item ${item.id}\`.`
		);
	}
	if (parent) lines.push(parent);
	return lines.join('\n');
}
