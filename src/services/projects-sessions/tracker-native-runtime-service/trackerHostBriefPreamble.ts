// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSessionRule } from '../../../repositories/projects-sessions/TrackerSessionRuleRepository.types';
import { mockModePlanningRule } from '../../../utils/agents-providers/mockModePlanningRule';
import { buildFlexityIssueHandling } from '../tracker-adapter-poll-service/githubIntakeRecord';
import { trackerAskOptionsRule } from './trackerAskOptionsRule';
import { trackerAutomationBrowserRule } from './trackerAutomationBrowserRule';
import { trackerSecretSafetyRule } from './trackerSecretSafetyRule';

function trackerLaunchRules(soft: number, hard: number) {
	return [
		'Never merge into a Greymass repository (stop at PR). For other repos, work on a branch and open a PR; merge only if Daniel authorized it or standing authorization for Harness PRs covers it. Production deploys/promotions require Daniel’s explicit approval.',
		'Outgoing messages/emails/posts on Daniel’s behalf must use `tracker draft create <file.json>` (Daniel approves the exact draft by tapping Send in Chief of Staff chat). Before raising a problem or asking Daniel, run `tracker check "<topic>"`; reuse existing items and if ignored, do not raise it again.',
		'',
		'## Tests',
		'Add or update relevant tests and run them before tracker done. Run only the tests relevant to your change: focused unit and E2E tests for changed modules and their dependents, plus typecheck and lint the changed files. Reuse GitHub CI results when available; run the full suite once per combined release.',
		'Portable CPU-heavy suites: `tracker host-work ssh auto -- <command>`. Host-bound heavy suites: `harness resources run --heavy-test -- <command>`.',
		'',
		'## Video evidence',
		'If the task asks for a video, deliver a screen recording of the real app, extract/inspect key frames, and list the timestamp of each extracted frame with what it shows.',
		'',
		'## Keep context small',
		`Target <=${soft.toLocaleString('en-US')} active context tokens (${hard.toLocaleString('en-US')} hard stop). Start from this brief; use \`tracker show <id>\` (never full history, \`--json\` dumps, or prior transcripts).`,
		'Use grep/tail/head instead of cat; read files in small ranges; never paste full logs, diffs, or pane dumps (aim <8,000 chars per tool result). Read one Tracker notes page at a time.'
	].join('\n');
}

export function standardBriefPreamble(
	item: TrackerItem,
	rules: TrackerSessionRule[],
	soft: number,
	hard: number
) {
	return [
		trackerSecretSafetyRule,
		'',
		trackerSessionRulesBrief(rules),
		'',
		trackerAskOptionsRule,
		'',
		trackerAutomationBrowserRule,
		'',
		'## Work on another computer',
		'Wrap remote checks/builds in `tracker host-work ssh <computer> -- ssh <host> <command>` and Colima proofs in `tracker host-work colima <computer> -- ssh <host> <proof-script>` (with task-owned teardown).',
		'',
		trackerLaunchRules(soft, hard),
		isBuildFlexity(item) && `\n${buildFlexityIssueHandling}\n`,
		'',
		'## Mock mode for costly app tests',
		mockModePlanningRule,
		''
	];
}

export function isBuildFlexity(item: TrackerItem): boolean {
	return [item.project, item.agent].some((name) => /^buildflexity(?:-app)?$/i.test(name ?? ''));
}

function trackerSessionRulesBrief(rules: TrackerSessionRule[]): string {
	return [
		'## Session rules',
		'Read the current rule set with `tracker rule list` before acting. Tracker syncs these rules between computers.',
		'When an incident calls for a durable rule, record it with `tracker rule add "<rule>" --from <incident> --skill <name>`.',
		'Read the relevant installed skills before the action. In Claude, use `~/.claude/skills`; in Codex, use `~/.codex/skills`.',
		'Read `secret-safe-computer-use/SKILL.md` before credential work and `computer-hygiene/SKILL.md` before using browsers, apps, simulators or background processes.',
		...rules.map(({ incident, skill, text }) => `- [${skill}, incident ${incident}] ${text}`)
	].join('\n');
}
