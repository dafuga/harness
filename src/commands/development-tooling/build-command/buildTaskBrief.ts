// @harness-uid u_kw7hf3onif
import { lastVerdictRule } from './buildLastVerdict';
import { posix } from 'node:path';
import { editIntro, editRules, variantRules } from './buildChangeBrief';
import { pageExampleRule, pageProps } from './buildExtendBrief';
import { briefFactsLimit, partFacts, partFactsPath } from './buildPartFacts';
import type { PartRows } from './buildPartRows.types';
import { markedFor, reuseBrief, scaffoldBrief, sourcesRule } from './buildScaffoldBrief';
import { shellBrief } from './buildShellBrief';
import { slotBrief } from './buildSlotBrief';
import { fieldRows, fieldTextRule, showsNoText } from './part-tester/partOwnText';
import { workerTestArgv } from './part-tester/workerTestArgv';
import { declaredProps } from './partProps';
import type { BuildPart, PlanPart, PublishedPlan, TaskBuild } from './buildTask.types';

const list = (parts: PlanPart[]) =>
	parts.map((part) => `- ${part.name}: ${part.description}`).join('\n') || '- none';

const propsRule =
	'Props: the plan lists page data by element, not by part, so nothing the crop shows is fixed content. Every text, label, count, date, name and on/off state in it is example data: take each as a typed prop through $props(), without a default, so the part that composes this one passes the real value. Take repeated rows as one array prop.';

const cropRule =
	"This path is relative to your task's working folder, where the file is committed: open it there. Everything this task needs is inside that folder; never search the disk outside it (no find or ls on /, the home folder or other checkouts).";

const noTextRule =
	'The crop shows no text: draw none. A label, count or caption near it belongs to the part that composes this one; an accessible name (aria-label) is not visible text. The shared tester fails this part if it shows any text of its own.';

/** Pure: a later round finds the last round's code in its two files: it repairs, never rewrites. */
const repairRule = (part: BuildPart) =>
	`Later rounds repair: a round after a failed one finds ${part.target} and ${part.test} as that round left them, not the scaffold. Read both before you write anything, keep what already passes and change only what the failed rows need; never write the part again from nothing.`;

/** Keep part workers off slow repo-wide CLI/typecheck/audit/tmp loops; the build check runs after. */
const verifyScopeRule = (test: string) =>
	`Stay fast and scoped: run only \`${workerTestArgv(test).join(' ')}\` (plus any read-only existing tests named above) to verify your edits, then stop. Do not run \`harness\` CLI commands (\`contracts\`, \`units\`, \`audit\`, \`verify\`), repo-wide \`svelte-check\`/\`typecheck\`/\`audit\`, read \`AGENTS.md\`, or write \`/tmp\` scripts—the build runs the part tests and real-browser tester right after your turn and returns any failure for repair.`;

/**
 * Pure: the example props the tester renders a part with. A part built from scratch exports its
 * one example; a shared layout part extended to draw one more page keeps it and adds the page's.
 */
function exampleRule(part: BuildPart) {
	if (part.extended) return pageExampleRule(part);
	return part.kind === 'page'
		? 'If the page takes props, export example props the same way a part does (<script module> export const example = { ... };) and read each top-level key of example directly in $props() with its own default (such as let { sidebar = example.sidebar, ... } = $props(), never wrapped in one prop like content): the tester renders the page with props: example and again with every value in example replaced by a marker, so every marker must show and no example row may remain; a page without props needs none.'
		: `Example props: export the props that reproduce the design crop from ${part.target} itself, as plain data: <script module lang="ts">export const example = { ... };</script>. The tester renders the part with them and looks for every row. Then it replaces every text and number in them with a marker and renders again: every marker must be visible and no row may remain, so nothing a row shows may be fixed content or stop at a part this one composes.`;
}

/**
 * What the build fixed for a part and how its shared tester judges it. The facts stand in the
 * brief, or, for a brief they would make too long for the task queue, in the file it names.
 */
function rowsBrief(plan: PublishedPlan, part: BuildPart, rows: PartRows, filed: boolean) {
	const example = exampleRule(part);
	const [list, ...facts] = partFacts(part.kind, rows);
	const file = `The contract rows and the look and phone facts the build fixed for this ${part.kind} before you started: ${partFactsPath(plan.folder, part.name)}\nRead that whole file before you write anything: the shared tester judges every row and fact in it. ${cropRule}`;
	return [
		filed ? file : list,
		...(showsNoText(rows) ? [fieldRows(rows).length ? fieldTextRule : noTextRule] : []),
		"After your turn the build's shared tester renders this part in a real browser and judges every row. A text row must be visible to a person: laid out with a real size, not clipped away (overflow, clip-path, the 1px visually-hidden pattern), not display:none or visibility:hidden, not transparent. A control row must be reachable by its role and accessible name. Your own test must pass too, but only the shared tester lets the part pass; the rows and the tester cannot be changed.",
		example,
		...(filed ? [] : facts)
	];
}

/** Pure: how a new part starts: its scaffold, what it may read, and the components to import. */
const newRules = (build: TaskBuild, part: BuildPart, listed: boolean) => [
	...scaffoldBrief(part),
	sourcesRule(Boolean(part.scaffold), Boolean(build.reuse?.units.length)),
	...variantRules(part),
	...reuseBrief(build.reuse, part, !listed, markedFor(build.parts, part))
];

/** Pure: the import line of a page's route test: the page under its own name, by relative path. */
const pageImport = (part: BuildPart) =>
	`import ${part.component} from '${posix.relative(posix.dirname(part.test), part.target)}';`;

/** Pure: the worker's brief for one planned part. */
export function buildTaskBrief(
	plan: PublishedPlan,
	build: TaskBuild,
	part: BuildPart,
	{ landed, rows }: { landed: Record<string, string | undefined>; rows?: PartRows }
) {
	const page = part.kind === 'page';
	const edit = part.action === 'edit';
	const brief = (filed: boolean, listed: boolean) =>
		[
			edit
				? editIntro(plan, part)
				: `Build the ${part.kind} ${part.component} ("${part.name}") in ${part.target} for the approved ${plan.name} design.`,
			`What it shows: ${part.description}`,
			...(part.decision ? [`Plan decision: ${part.decision}`] : []),
			...(part.image ? [`Design crop: ${plan.folder}/${part.image}\n${cropRule}`] : []),
			...layoutTargets(plan, part),
			`Composes: ${composes(build, part, landed, plan.name)}`,
			...(rows ? [...slotBrief(build, rows), ...shellBrief(build, rows)] : []),
			page ? `Data it shows:\n${list(plan.data)}` : propsRule,
			...(edit ? editRules(plan, part) : newRules(build, part, listed)),
			...(rows ? rowsBrief(plan, part, rows, filed) : []),
			...(build.judge ? [lastVerdictRule(build.judge, part)] : []),
			repairRule(part),
			page
				? `Write ${part.test}: import the page with the line ${pageImport(part)} (a later plan finds the built page through it), render it with svelte/server and assert its visible text.`
				: `Write ${part.test}: render it with svelte/server with two different sets of props and assert the visible text of each.`,
			'Use the shared --hx-* tokens; no literal colours.',
			`Write only ${part.target} and ${part.test}; the task refuses any other file.`,
			verifyScopeRule(part.test)
		].join('\n\n');
	return fitted(brief, Boolean(rows));
}

/**
 * Pure: the first brief the task queue accepts. A longer one first names the reusable components
 * by their committed list, then leaves the facts to the part's committed file too.
 */
function fitted(brief: (filed: boolean, listed: boolean) => string, facts: boolean) {
	const inline = [brief(false, true), brief(false, false)];
	const fits = inline.find((text) => text.length <= briefFactsLimit);
	return fits ?? (facts ? brief(true, false) : inline[1]);
}

function composes(
	build: TaskBuild,
	part: BuildPart,
	landed: Record<string, string | undefined>,
	page: string
) {
	const used = build.parts.filter((child) => part.uses.includes(child.name));
	const line = (child: BuildPart) =>
		`- ${child.component}: ${child.target}\n  Props: ${declaredProps(landed[child.target])}${pageProps(page, landed[child.target])}`;
	const rule =
		'Import each of these files and render it where the design draws it; do not draw one again inline.';
	return used.length ? [rule, ...used.map(line)].join('\n') : 'none';
}

/** Sections and the page match the desktop artboard and, separately, the phone one. */
function layoutTargets(plan: PublishedPlan, part: BuildPart) {
	if (part.kind === 'component') return [];
	const [desktop, ...rest] = plan.artboards;
	const phone = rest.at(-1);
	return [
		`Desktop target: ${desktop} (${plan.folder}/artboard-0.png).`,
		...(phone
			? [
					`Phone target: ${phone} is its own layout (${plan.folder}/artboard-${plan.artboards.length - 1}.png); at widths up to 600px follow it instead of stacking the desktop layout.`
				]
			: [])
	];
}
