// @harness-uid u_s74fqeh5uv
import type { Guide } from './guide';
import { bugRepairPolicy } from '../../utils/development-tooling/bugRepairPolicy';

export const loopGuide: Guide = {
	topic: 'loop',
	summary: 'Use inherited loop templates to drive, evaluate, and trace agent work.',
	steps: [
		'Search templates and existing loops before choosing the work loop.',
		'Create the loop from a built-in or project template with the human-facing goal.',
		'Use next-step guidance to keep work aligned with inherited steps and evaluators.',
		'Complete steps with concrete evidence such as tests, browser checks, screenshots, or deployment proof.',
		'Run loop evaluators as a repeatable proof layer, not as a substitute for judgment.'
	],
	rules: [
		...bugRepairPolicy(),
		'Built-in loops cover feature, fix, bug-fix, regression-prevention, refactor, and visual-change work.',
		'Choose bug-fix for failing-test-first repairs; choose regression-prevention for root-cause repairs with enforced guards.',
		'Record failing and passing proof from the same unchanged regression test; retry repairs and keep verification pending while checks fail.',
		'When the repair changes tracked build configuration, declare exact paths on the red record with --fix-input package.json playwright.config.ts. Green inherits those paths and runs the same command on the committed fix. The records retain both sets of file hashes. Tests, fixtures, harness.verify.json and all undeclared runner files stay frozen.',
		'Command and benchmark proof can run in projects with legacy scenario manifests. If the command emits screenshots, Harness validates the committed scenario manifests to resolve those captures.',
		'For prevention, wire the guard into normal verification and prove reintroducing the original failure makes it fail in isolation, then restore and prove it passes.',
		'Use loop siblings in a bug-fix loop after the green checkpoint. It records the root cause and evaluates similar sites on committed source.',
		'Use loop siblings --report-only for a read-only sweep, or --repair with a trusted --test-command to dispatch confirmed sites in separate worktrees.',
		'Commit useful files in specification/bug-classes so loop review-bugs can evaluate later commits against the base branch.',
		'Use loop security init to seed a repository attack-surface description and security bug classes. Scan committed source, revalidate the leads under explicit run limits, then prepare a bug-fix loop for each confirmed finding.',
		'Agents perform retries. Ordinary project evaluators run their declared checks; sibling repairs use the explicit repair option.',
		'For affected UI flows, exercise the browser and capture fresh inspected screenshots.',
		'Use loop record --phase capture for routine or historical screenshot and benchmark collection without a failing checkpoint. A completed failed command keeps its available observations as failed; an empty or unfinished execution is refused.',
		'Independent capture runs retain their original revision, files and hashes in Git history. They never satisfy red-green regression steps, full verification or budget approval.',
		'Browser normal flows, including screenshots and videos, require no unexpected console.error or pageerror events. Preserve diagnostics for expected errors and assert their exact messages in that test; fix unexpected errors with the same unchanged red-green regression.',
		'Project templates can extend one parent loop and override steps by id.',
		'Normal tests, browser checks, audit, build, and deployment proof remain source of truth.'
	],
	antiPatterns: [
		'Do not make vague steps like "finish feature".',
		'Do not mark a step complete without concrete evidence.'
	],
	exampleCommands: [
		'harness loop search feature',
		'harness loop create newsletter-signup --from feature --goal "Visitors can subscribe"',
		'harness loop next newsletter-signup',
		'harness loop evaluate newsletter-signup',
		'harness loop siblings --report "Heavy JSON parsing during touch interaction" --report-only',
		'harness loop review-bugs origin/main',
		'harness loop security scan sensitive-data-in-logs --max-duration-ms 60000',
		'harness loop record newsletter-signup --phase capture --test tests/signup.spec.ts --command "bun run test:signup"'
	]
};
