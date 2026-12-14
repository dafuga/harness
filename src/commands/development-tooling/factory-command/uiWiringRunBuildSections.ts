import type { z } from 'zod';
import { isInteractiveComponent } from './uiInteractiveScriptRules';
import { formatDynamicRouteExample } from './uiWiringDynamicRoute';
import { formatSafeComponentHrefRule } from './uiWiringSafeComponentHref';
import type { wiring } from './uiWiringPlan';
import { exampleFieldMarkup, fieldPropShape } from './uiWiringPropShapes';

type PinnedBinding = z.infer<typeof wiring>['bindings'][number];

const escapeText = (v: string) =>
	v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
const escapeAttribute = (v: string) => escapeText(v).replace(/"/g, '&quot;');
const componentBase = (path: string) => (path.split('/').pop() ?? path).replace(/\.svelte$/, '');
const isShellComponent = (path: string) => componentBase(path).endsWith('Shell');

export function shellSpecificInstructions(plan: z.infer<typeof wiring>): string {
	const hasShell = plan.bindings.some((b) => isShellComponent(b.component)) || plan.target.endsWith('Shell');
	if (!hasShell) return '';
	return [
		'Shell component rules (strictly enforced by per-viewport hard eye checks):',
		'- Preserve the EXACT pinned `import type { <ShellName>Props } from \'./<ShellName>.types\';` and exact `let { ... }: <ShellName>Props = $props();` declaration verbatim from the Target section below — never add, rename, or omit props.',
		'- Account avatar (`.avatar` inside `#account-btn`): NEVER hardcode a literal letter like `A`; always derive the single uppercase initial dynamically from `accountIdentityNameAvatar`: `{(accountIdentityNameAvatar || \'\').trim().slice(0, 1).toUpperCase() || \'?\'} `. Bound data fields may never appear as hardcoded design literals.',
		'- Phone bottom bar (`nav.tabbar`, shown at `@media (max-width: 640px)`): MUST render a 5-column grid (`grid-template-columns: repeat(5, 1fr)`) with all 5 items from the phone design: `<a href="/home">Home</a>`, `<a href="/tasks">Tasks</a>`, `<a href="/reminders">Reminders</a>`, `<a href="/agents">Agents</a>`, and `<button id="nav-more" type="button" data-action="morePhone" aria-expanded={moreOpen} onclick={() => { moreOpen = !moreOpen; morePhone?.(); }}>More</button>`.',
		'- Declare `let moreOpen = $state(false);` in `<script lang="ts">` right after `$props()`. When `moreOpen` is true (`{#if moreOpen}`), render a visible overflow menu (`<nav class="more-menu" aria-label="More pages">`) with plain `<a href="...">` links for the remaining 5 pages: `Projects` (`/projects`), `Scheduled` (`/scheduled`), `Plans` (`/plans`), `Settings` (`/settings`), and `Vault` (`/vault`). Pressing `Escape` while `moreOpen` is true MUST close the menu (`moreOpen = false`) and return focus to `button#nav-more`.',
		'- Top-bar actions slot (`topbarActions`, typed in `./HubPagesShell.types.ts` — do NOT add `import type { Snippet } from \'svelte\'` in `.svelte`): render `{@render topbarActions?.()}` inside the top-bar right action group immediately to the left of `#account-btn` so the assembly can mount `FeedbackWidget` natively without fixed positioning.',
		'- Sample mode pill (`sampleMode?: boolean`, `[data-sample-banner="true"]`, text "Sample data"): render ONLY when `sampleMode` is true (never in live mode). Give it its own dedicated layout slot in the top bar (in flex flow, NEVER `position: absolute` over headings or Dismiss) so it never covers any control or heading at 1440/768/390/360.',
		'- Single sample-mode notice (`sampleNotice?: string | null`, `onDismissNotice?: () => void`): declare `let dismissedNotice = $state(\'\');` and render AT MOST ONE fixed overlay notice (`<div class="shell-notice" role="status" data-shell-notice="true">`) ONLY when `sampleMode && sampleNotice && dismissedNotice !== sampleNotice` (a new `sampleNotice` string replaces the old one automatically without stacking; live mode renders no notice). Position it fixed (`position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 55;` on desktop/tablet; `bottom: 76px; left: 16px; right: 16px; transform: none;` above the phone tabbar at `@media (max-width: 640px)`) so it moves NO page content and covers NO control or heading. Include `<button type="button" data-action="onDismissNotice" onclick={() => { dismissedNotice = sampleNotice ?? \'\'; onDismissNotice?.(); }}>Dismiss</button>` with `min-height: 44px` on phone (`<= 640px`) and keyboard access.',
		'- Side menu (`nav.sidebar`): do NOT include a "Needs you" link yet (keep the exact 9 primary routes: Home, Tasks, Reminders, Agents, Projects, Scheduled, Plans, Settings, Vault).',
		'- Active route: apply BOTH `class:is-active={...}` AND `aria-current={... ? \'page\' : undefined}` from `pathname` on every nav link in `.sidebar`, `.tabbar`, and `.more-menu` (with `/home` active for `/home` or `/`; leave all links inactive on `/needs-you`).',
		'- Chief button (`#chief-btn`): display `Chief of Staff` on desktop/tablet and `Chief` on phone (`<span class="chief-label-full">Chief of Staff</span><span class="chief-label-short">Chief</span>`, where `.chief-label-short { display: none; }` by default and `@media (max-width: 640px) { .chief-label-full { display: none; } .chief-label-short { display: inline; } }`).'
	].join('\n');
}

export function reminderExamples(plan: z.infer<typeof wiring>) {
	if (plan.target !== 'Reminders') return '';
	const tile = plan.bindings.filter((b) => b.component.endsWith('/ReminderAgendaTile.svelte'));
	if (!tile.some((b) => b.kind === 'action' && b.prop === 'onOpen') || !tile.some((b) => b.kind === 'field' && b.prop === 'openLabel'))
		return '';
	return [
		'ReminderAgendaTile.svelte is standalone. Its only button is Open. Use exactly <button type="button" data-action="onOpen" data-field="openLabel">{openLabel}</button>. You may add styling and an arrow. Keep the literal data-action on the button itself. openLabel supplies text only. No row variable, onclick, callback prop or other button in this file.',
		'Render both work and personal groups directly in HubRemindersPage.svelte. Use {#each [work, personal] as group} and {#each group.rows as row} inside it. The shell owns the scope switch. Do not add scope tabs, selection state or a setter.',
		'HubRemindersPage.svelte repeats the row markup. Always show <button type="button" data-action="onOpen" onclick={row.onOpen} disabled={!row.onOpen}>Open</button> in each article. Keep New reminder visible with data-action="onNewReminder". Never gate these controls on optional callback presence.'
	].join('\n');
}

function taskLink(b: { route?: string; step: string; component: string }) {
	return (b.route ?? b.step) === '/tasks/:id' && b.component.endsWith('/HubTasksPage.svelte')
		? '<ul data-field="tasks">{#each tasks as row (row.id)}<li><a href={"/tasks/" + encodeURIComponent(row.id)}>Open task</a></li>{/each}</ul>'
		: '';
}

function populatedPropsFor(plan: z.infer<typeof wiring>, componentPath: string): Record<string, unknown> | undefined {
	const pop = (plan.states ?? []).find((s) => !('notApplicable' in s) && s.name === 'populated');
	return pop && 'fixtureProps' in pop ? pop.fixtureProps?.[componentPath] : undefined;
}

function routeAnchorExample(plan: z.infer<typeof wiring>, b: PinnedBinding): string {
	const route = b.route ?? b.step;
	if (!route.includes('/:')) return `<a href="${escapeAttribute(route)}">${escapeText(b.label)}</a>`;
	const hrefExpr = formatDynamicRouteExample(route, populatedPropsFor(plan, b.component), b.prop);
	return `<a ${hrefExpr}>${escapeText(b.label)}</a>`;
}

export function plainRouteInstruction(plan: z.infer<typeof wiring>) {
	const routes = plan.bindings.filter((b) => b.kind === 'route');
	const compHrefProp =
		plan.kind === 'component'
			? plan.bindings.find((b) => b.kind === 'field' && /^(?:href|url)$/i.test(b.prop))?.prop
			: undefined;
	const compHrefNote = compHrefProp
		? `Component dynamic href rule: ${formatSafeComponentHrefRule(compHrefProp)}.`
		: '';
	if (!routes.length) return compHrefNote;
	const hasParam = routes.some((b) => (b.route ?? b.step).includes('/:'));
	const paramNote = hasParam
		? ' Row links: use exactly encodeURIComponent(<row>.<idField>), no String(), no ?? or || fallback, and never a literal ":param".'
		: ' Unplanned, dynamic, script (for example javascript:) and external hrefs are rejected.';
	return [
		'Planned routes are plain anchors only, with no callbacks, no data-action and no onclick. Use the EXACT visible text from the approved design HTML inside each <a> (a binding label describes purpose/aria-label, NOT visible text when the design shows shorter text like "Answer"). Use exactly these hrefs and no other href.' +
			paramNote +
			' ' +
			routes.map((b) => taskLink(b) || routeAnchorExample(plan, b)).join(' '),
		compHrefNote
	]
		.filter(Boolean)
		.join('\n');
}

function shellRouteAnchor(binding: PinnedBinding) {
	const href = binding.route ?? binding.step;
	const current = href === '/home' ? 'pathname === "/home" || pathname === "/"' : `pathname === ${JSON.stringify(href)}`;
	return `<a href="${escapeAttribute(href)}" aria-current={${current} ? 'page' : undefined}>${escapeText(binding.label)}</a>`;
}

export function sourceExample(plan: z.infer<typeof wiring>, root?: string, reusedPaths?: ReadonlySet<string>) {
	return [...new Set(plan.bindings.map((b) => b.component))]
		.filter((path) => !reusedPaths?.has(path))
		.map((path) => {
			const base = componentBase(path);
			const shell = isShellComponent(path);
			const rows = plan.bindings.filter((b) => b.component === path);
			const names = [...new Set(rows.filter((b) => b.kind !== 'route').map((b) => b.prop))];
			if (shell) for (const name of ['children', 'pathname']) if (!names.includes(name)) names.push(name);
			const elements = rows
				.filter((b) => !(b.prop === 'tasks' && rows.some((r) => taskLink(r))))
				.map((b) =>
					b.kind === 'route'
						? shell
							? shellRouteAnchor(b)
							: taskLink(b) || routeAnchorExample(plan, b)
						: b.kind === 'action'
							? `<button type="button" data-action="${escapeAttribute(b.prop)}" onclick={${b.prop}}>${escapeText(b.label)}</button>`
							: exampleFieldMarkup(fieldPropShape(plan, b, root), escapeAttribute(b.prop))
				);
			if (shell) elements.push('<main class="content">{@render children?.()}</main>');
			return [
				`Example for ${path}:`,
				`<script lang="ts">import type { ${base}Props } from './${base}.types';let {${names.join(',')}}: ${base}Props = $props();</script>`,
				...elements
			].join('\n');
		})
		.join('\n');
}

export function stateFixtureAndDateRules(plan: z.infer<typeof wiring>): string {
	const parts: string[] = [];
	const nullableProps = new Set<string>();
	let hasDateField = false;
	const scanDates = (v: unknown) => {
		if (!v || typeof v !== 'object') return;
		if (Array.isArray(v)) {
			for (const item of v) scanDates(item);
			return;
		}
		for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
			if (/(?:At|Date|Time)$/.test(k) && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
				hasDateField = true;
			}
			scanDates(val);
		}
	};
	for (const st of plan.states ?? []) {
		if ('notApplicable' in st || !st.fixtureProps) continue;
		for (const [compPath, propsObj] of Object.entries(st.fixtureProps)) {
			scanDates(propsObj);
			if (!compPath.includes('/pages/') || !propsObj || typeof propsObj !== 'object') continue;
			for (const [prop, val] of Object.entries(propsObj as Record<string, unknown>)) {
				if (val === null) nullableProps.add(prop);
			}
		}
	}
	if (nullableProps.size) {
		parts.push(
			`Nullable page props (MUST declare "| null" in $props() type, default to null, and render a visible empty-state sentence when the prop is null instead of a blank card): ${[...nullableProps].sort().join(', ')}.`
		);
	}
	if (hasDateField || plan.bindings.some((b) => /(?:At|Date)$/.test(b.prop))) {
		parts.push(
			`Date formatting (required for every *At field): import { timeLabel } from '$reports/helpers/strings/formatTime'; and render {timeLabel(value)} (never raw {x.createdAt}, never .slice(0, 10), never .toISOString()).`
		);
	}
	return parts.join(' ');
}

export function generalMarkupAndTouchPromptLines(): string {
	return [
		'General markup, list, touch-target and separator rules (apply to EVERY page and component):',
		'- UNBULLETED LISTS (<ul>/<ol>): Every <ul> or <ol> without visible bullets MUST set `list-style: none; margin: 0; padding: 0;` so its items align flush with the heading or other values (never leave browser default bullet indent).',
		'- TOUCH TARGETS (44px): Apply 44px touch sizing ONLY to real interactive controls (<a>, <button>, <input>). For inline text links (breadcrumbs, back links, action links), set ONLY `min-height: 44px` (height, NOT `min-width: 44px`). Reserve `min-width: 44px; min-height: 44px` for icon-only buttons. Non-interactive status labels, pills, badges and chips keep their normal compact height.',
		'- INLINE SEPARATORS (· / — / -): Keep text and a following dash or dot separator in one text run with a space on both sides (e.g. `{a} · {b}` or `{a} — {b}`), never glued to the word.',
		'- STATUS LABELS: Format EVERY status/state/receiptState/source pill or badge through `import { statusLabel } from \'$reports/helpers/strings/humanize\';` and render `{statusLabel(value)}` (first letter capital, no underscores, same words as the filter — e.g. `running` -> `Running`, `in_progress` -> `In progress`, `upcoming` -> `Upcoming`). Never render raw lowercase or underscore status values directly.',
		'- WRITING ACTIONS (NO SILENT SUCCESS): Every writing action (send, save, submit, answer, approve, deny, delete) MUST show all three visible results: running (e.g. "Sending..." / disabled), succeeded (a visible confirmation notice or newly appended item so visible text differs from the state before), and failed (visible error text keeping the user\'s draft/choice). Never only clear the input on success.'
	].join('\n');
}

export function interactiveComponentPromptSection(plan: z.infer<typeof wiring>): string {
	if (!isInteractiveComponent(plan)) return '';
	return [
		'Interactive component <script lang="ts"> rules (allowed because this plan has reach states or ui-local actions):',
		'- ALLOWED in <script>: $props() destructuring; let x = $state(<literal or prop>); const y = $derived(...); named functions (including async function handleSubmit() { if (sending) return; sending = true; try { await actionProp({ ... }); ... } catch (err) { ... } finally { sending = false; } }); $effect only to reset local state on changed id or focus a bind:this element; bind:value={stateVar} on inputs/textareas.',
		'- STILL REFUSED: fetch/network, localStorage/sessionStorage, setTimeout/setInterval, unapproved imports, window/document access outside focus/Escape, undeclared calls, or custom date formatting (use timeLabel).',
		'- PHONE TOUCH TARGETS (44px): At <= 760px, apply 44px touch sizing ONLY to real controls (<a>, <button>, <input>). For inline text links (such as back links #pg-needs-you/#pg-tasks/#pg-projects and breadcrumb links nav.ex-crumb a), set `min-height: 44px; display: inline-flex; align-items: center; justify-content: flex-start; padding-left: 0;` (height only, NOT `min-width: 44px`). Status labels keep their normal height.',
		'- ESCAPE CLOSES DIALOGS + RETURNS FOCUS: Every dialog, sheet, or drawer (role="dialog" or component with a close/onCancel action) MUST handle Escape keydown (onkeydown) to close (calling close() / closing internal state) and return focus to the button that opened it.',
		'- Short allowed patterns:',
		'  (a) NeedsYouAnswer: let selected = $state<number | null>(null); let freeText = $state(""); let focusFreeText = $state(false); let phase = $state<"idle" | "confirming" | "sending" | "sent" | "failed">("idle"); AskAnswerForm renders the 2-col options grid (>=640px), "Other / reply" tile, "Your answer" textarea, confirm box, and button#pg-submit-answer using AskAnswerFormProps; parent submits { itemId, option } or { itemId, text: trimmed } (or "Request changes\\n" + trimmed), adding confirmed: true ONLY after confirmation and NEVER confirmed: false.',
		'  (b) ChiefOfStaffWidget: accept optional sampleMode?: boolean, loading?: boolean, loadError?: string | null; let draftText = $state(draft ?? ""); let sending = $state(false); let sent = $state(false); let sampleSent = $state(false); let errorMsg = $state<string | null>(null); let pendingId = $state(""); on input call onDraftChange?.(draftText); async function handleSend() { if (sending || loading || !draftText.trim()) return; errorMsg = null; if (sampleMode) { sampleSent = true; sent = false; draftText = ""; onDraftChange?.(""); return; } sending = true; pendingId = pendingId || "msg-" + String(messages.length + 1); try { await sendChiefMessage({ id: pendingId, text: draftText.trim() }); sent = true; sampleSent = false; draftText = ""; onDraftChange?.(""); pendingId = ""; } catch (e) { errorMsg = e instanceof Error ? e.message : "Could not send message. Try again."; } finally { sending = false; } } Render sample/sent/error banner OUTSIDE .cos-messages directly above .cos-composer so it is always visible without scrolling at 1440/768/390.',
		'  (c) FeedbackWidget: receive path: string from props (never window/globalThis.location); render <img src={previewScreenshot ?? screenshot} alt="Captured page" /> inside .shot — NEVER copy design-sheet decoration ("Shell top bar", .mock-nav, .mock-card, .mock-line); in sampleMode capturePage and cropScreenshot still work locally and ONLY Send is disabled with its reason; document.activeElement (read-only) is allowed inside the dialog focus-trap keydown handler; use onpointerdown/move/up on .shot calling cropScreenshot in handlePointerUp.'
	].join('\n');
}
