// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { withArtboardData } from './uiWiringDataFields';
import { inventoryItems, planningInventory, rebindComponentPath } from './uiWiringInventory';
import { discoverCatalog } from './uiWiringDiscovery';
import { uiStates, type wiring } from './uiWiringPlan';
import { collectionSpecFor, collectionsPromptText } from './uiWiringCollections';
import { needsPromptForTarget } from './uiWiringNeedsCommand';
import { approvedCatalogComponents, canonicalComponentPath, compositionPromptText } from './uiWiringComposition';
import { galleryPromptText, navigationEvidencePrompt } from './uiWiringGallery';
import {layoutInstructions} from './uiLayoutBoundary';
import { stateFixtureIssues, stateFixturePrompt } from './uiWiringStateFixtures';
import { pinnedBindingRows, plannedFixtureTargets, rawFixtureDiagnostics, type FixtureTargetSummary } from './uiWiringStateFixturesValue';
import { designPromptSection } from './uiWiringDesign';
import { exampleFieldMarkup, fieldPropShape, operationRowShapesPrompt, perFileOwnershipSection, propShapesPromptSection } from './uiWiringPropShapes';
import { baseElementRulesPromptLines } from './uiBaseStylesheetRules';
import { isInteractiveComponent } from './uiInteractiveScriptRules';
import { validHubTokensPromptLines } from './uiColorTokenCheck';
import { slotMapPromptSection } from './uiWiringSlotMap';
import { formatDynamicRouteExample } from './uiWiringDynamicRoute';

type PinnedBinding = z.infer<typeof wiring>['bindings'][number];
export type InferPlanSnapshot = Pick<z.infer<typeof wiring>, 'states' | 'bindings' | 'components'> & {
	target?: string;
	issues?: string[];
	allowedPaths?: string[];
	pinnedTargets?: FixtureTargetSummary[];
	pinnedBindings?: PinnedBinding[];
};

export function resolveFinalPaths(root: string, target: string, bindings: readonly PinnedBinding[]) {
	const spec = collectionSpecFor(target);
	const raw = [
		...bindings.map((b) => b.component),
		...approvedCatalogComponents(target).map((c) => c.component),
		...(spec ? [spec.component] : [])
	];
	return [...new Set(raw.map((p) => rebindComponentPath(root, p, false) ?? canonicalComponentPath(p)))];
}

function pinnedTablePrompt(root: string, target: string, bindings: readonly PinnedBinding[]) {
	const allowedPaths = resolveFinalPaths(root, target, bindings);
	if (!allowedPaths.length && !bindings.length) return '';
	return (
		'Pinned binding table (use ONLY these resolved final component paths and bindings; never invent unregistered component paths in uiWiring.bindings or state.fixtureProps): ' +
		JSON.stringify({ allowedPaths, bindings: pinnedBindingRows(bindings) })
	);
}

function taskDetailRules(target: string) {
	if (/^(Hub)?TaskDetail(Page)?$/.test(target))
		return 'Use ReadTaskDetail.read-task-detail (GET /api/tasks/:id) for title, status, project, agent, startedAt, currentWork, and latestNote, with taskId from the route param. HubTaskDetailPage owns the prop "title" (from ReadTaskDetail) and renders it ONLY via <PageHeading title={title || "Task not found"} />—NEVER hardcode "Task details" as <h1>, NEVER use currentWork as the <h1> page title (currentWork belongs ONLY inside the detail card body), and NEVER pass subtitle or countLabel to <PageHeading> (project stands in the eyebrow above <h1> and status stands in the status pill beside the heading). Omit any 42px decorative glyph (.ny-glyph). Show all typed TaskDetailResult fields (status, project, agent, dates formatted for humans via timeLabel like "Today 09:00", currentWork, and latestNote as plain wrapping paragraph text with explicit label "Latest note" above it, never cut off or truncated) in a label/value list with its own columns (grid-template-columns: minmax(0, 1fr)). Give the task card the EXACT same left and right edges as the heading row (width: 100%; max-width: 100%; box-sizing: border-box; margin-inline: 0; full width on tablet and phone, never indented under the title or overflowing the right content margin). At phone (max-width: 700px), stack the status pill UNDER the title (flex-direction: column; align-items: flex-start; gap: 8px) so the title is not squeezed into four lines. In the avatar circle render ONLY 1-2 uppercase initials derived from agent (e.g. agent.trim().split(/\\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(), like "AR"), NEVER the full name inside the circle; render the full agent name beside it. Style the Open chat button with the gold token pair: background: var(--hx-color-primary-gold); color: var(--hx-color-primary-gold-ink); border-color: var(--hx-color-primary-gold-line) (hover: var(--hx-color-primary-gold-hover)). In empty state (title/task null/missing), show "Task not found" ONCE in PageHeading, and render ONLY "It may have been removed or the link is wrong." in the notice box with a link back to /tasks and no blank data card (never repeat "Task not found"). Open chat uses OpenTaskChat.open-task-chat and passes the task/taskId, control uses ControlTask.control-task. Never bind TaskDetailFactory.';
	if (/^(Hub)?ProjectDetail(Page)?$/.test(target))
		return 'Use ReadProject.read-project (GET /api/projects/:projectId) for project (ProjectSummary: id, name, role, collaborationCommit, sourceRepository, createdAt, ownerId). Leave out any app list or app count (ReadProject does not return apps). Always render human labels beside every field (Repository, Commit, Owner, Created)—never dump raw IDs without labels. When project is null/missing, show a status/error notice and no blank data card. Link to the project Parts page (/projects/:id/parts).';
	if (/^(Hub)?Projects(Page)?$/.test(target))
		return 'ProjectCard renders one ProjectSummary (name, role, sourceRepository, createdAt formatted for humans) and owns the Open project link (/projects/:id) INSIDE the card (never on HubProjectsPage below the card). Render project.name as <h2>{project.name}</h2> (NEVER <h1>; PageHeading owns the page\'s ONLY <h1>), keep action buttons/links inside the card, and left-align the page heading with the cards. Never invent app counts, "Shared" badges, or recent activity. Put "No screenshot yet" only as a muted preview caption when no capture field exists, never as the card title.';
	if (/^(Hub)?Agents(Page)?$/.test(target))
		return 'On AgentCard, follow the component slot map strictly: small label (.ny-project) = agent.name, card title heading (<h2>) = agent.currentTask ("No current task" when empty/null), meta line (.ny-kind) = "{agent.state} · {agent.machine}" with a middot separator (omit separator if machine is empty) and flex-wrap: wrap, and map tile variant styling by agent.state. Never duplicate a field twice in one card. Never put duplicate id attributes (like id="pg-open-chat") inside repeated cards—use data-action="openChat" instead. Never render a permanent status/success sentence (like "Chat composer ready.") without a state that carries it; Open chat calls openChat(agent) to open that agent\'s chat thread.';
	if (/^(Hub)?NeedsYouAnswer(Page)?$/.test(target))
		return 'FIXED CONTRACT for HubNeedsYouAnswerPage & AskAnswerForm: HubNeedsYouAnswerPage owns ALL state: selected: number | null (starts null) and phase: "idle" | "confirming" | "sending" | "sent" | "failed" (starts "idle"), resetting both when ask?.itemId changes. Named HubNeedsYouAnswerPageProps: { ask: OpenAskSummary | null; submitAnswer?: (payload: { itemId: string; option: number; confirmed?: true }) => Promise<void> }. AskAnswerForm holds NO state of its own with named AskAnswerFormProps: { question: string; options: readonly OpenAskOption[]; confirm: "deploy" | "money" | "secret" | null; selected: number | null; disabled: boolean; onSelect: (index: number) => void } (NO loose row.options variants—options is ALWAYS the flat OpenAskOption[] list of one ask). Inside AskAnswerForm, render each option as a real <button type="button" role="radio" aria-checked={selected === i} data-action="selectOption" {disabled} onclick={() => onSelect(i)} onkeydown={...}> with working arrow keys. ask.confirm is a category ("deploy" | "money" | "secret" | null)—NEVER print the raw category word. Before Submit is clicked (phase === "idle"), show NOTHING for confirm. Only in phase === "confirming", map ask.confirm via a small UI helper (NOT in the data module): deploy -> "This starts a deploy. Send this answer?", money -> "This spends money. Send this answer?", secret -> "This touches a secret. Send this answer?", unknown non-null -> "Please confirm this answer.", with Confirm (button[data-action="confirmSubmit"]) and Cancel (button[data-action="cancelConfirm"]). Place button#pg-submit-answer inside the form card; disable it while selected === null || phase === "sending" || phase === "sent". With ask.confirm set: first click enters confirming (0 calls); Confirm sends await submitAnswer({ itemId: ask.itemId, option: selected, confirmed: true }). Without ask.confirm (null): first click sends await submitAnswer({ itemId: ask.itemId, option: selected }). Double-click sends at most 1 call. sending: button "Sending..." disabled; resolves: "Answer sent" + link back to /needs-you; rejects: error text, selection kept, active "Try again" button. Render back link to /needs-you above PageHeading; omit raw agent IDs; h1 left edge matches card left edge. In empty state (ask: null), use neutral PageHeading title "Question not found" with one sentence and back link, no form. Include states with typed reach using selector [role="radio"] nth 0 (NOT ul.ask-options): BOTH an ask WITH confirm="deploy" (populated, selected [0 calls], confirming [0 calls], sending [1 call confirmed:true], sent [1 call confirmed:true], failed [1 call]) AND an ask WITHOUT confirm=null (e.g. sentDirect [clicks: [role="radio"] nth 0, button#pg-submit-answer, 1 call with expectedPayloadKeys: ["itemId","option"]]). Never reuse HubHomeChoices.';
	if (/^(Hub)?NeedsYouList(Page)?$/.test(target))
		return 'HubNeedsYouListPage owns asks: OpenAskSummary[] from ReadOpenAsks (GET /api/needs-you). Wrap each <AskCard> in ONE <a class="ask-card-link" href={"/needs-you/" + encodeURIComponent(ask.itemId)}> so the whole card is the link (one link per ask, NO nested <a> or <button> inside AskCard). Inside AskCard: render "Answer" as a styled button-like <span> on the right with the EXACT visible text "Answer" (never "Answer ask"); render the recommended badge with the EXACT text "Recommended" (never "Recommended: label - effect") and render the recommended option label and effect on their own line below; ensure nothing overlaps on phone (390px). Never put a form or submit button inside a card. In populated state, include at least 2 asks, one with a long multi-sentence question. In empty state, render the visible sentence "Nothing needs you right now" with zero cards.';
	if (/^(Hub)?Reminders(Page)?$/.test(target))
		return 'On HubRemindersPage, format every ISO timestamp for humans (e.g. new Date(row.dueAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })), never rendering raw ISO text, and set box-sizing: border-box and max-width: 100% on <main> and its children so tablet (768px) and phone (390px) never overflow horizontally.';
	if (/^(Hub)?Vault(Page)?$/.test(target))
		return 'On HubVaultPage, omit any Review button on VaultRequestCard (approval happens on your phone; do not bind review or invent an operation). VaultRequestSummary.safeOutcome is a nullable outcome summary (e.g. "Token issued", "Denied on phone", "Timed out", or null while pending—NEVER a fake scope like "Project scope"/"Workspace scope" and NEVER "General"); render the chip ONLY when request.safeOutcome is non-empty ({#if request.safeOutcome}) and omit the chip when null/empty. Map VaultRequestCard status badge/dot explicitly per value—NEVER a two-way ternary (status === "pending" ? ... : "approved"): "approved" -> green, "pending" -> amber, "denied" -> red, "expired" and EVERY unknown status (e.g. "revoked") -> neutral grey; always display the real status text. Pending is selected at the start (activeFilter starts as "pending"); Pending shows only status === "pending" (empty sentence: "No pending requests") and History shows status !== "pending" (empty sentence: "No request history yet"). In populated state, include at least 2 pending requests (safeOutcome: null) AND 4 history requests covering "approved", "denied", "expired", and one unknown status ("revoked") with realistic outcome strings or null. Include a "history" state reusing populated fixtureProps with reach: { clicks: [{ selector: "button#pg-history" }] } showing the approved, denied, expired, and unknown ("revoked") cards.';
	if (/^(Hub)?Scheduled(Page)?$/.test(target))
		return 'On HubScheduledPage, bind All, Tracker, and Claude filter buttons as ui-local state with activeFilter starting as "all" (filtering the given scheduled list client-side by run.source, zero network requests per click). Format due time via import { timeLabel } from "$reports/helpers/strings/formatTime" ({timeLabel(run.dueAt)}). Display source names with a capital ("Tracker", "Claude"). On ScheduledCard, never put duplicate id attributes (like id="pg-open-chat") inside repeated cards—use data-action="openChat" instead. Never render a permanent status/success sentence (like "Chat composer ready.") without a state that carries it; Open chat calls openChat(run) to open the run\'s agent chat thread. In populated state, include at least 2 tracker and 2 claude runs.';
	if (/^ProjectPageDetail$/.test(target))
		return 'In the ProjectPageDetail header, show each field at most once: route beside the title (NOT also as a yellow pill), summary under the title once (NOT repeated above and below pills), and pills ONLY for Lifecycle and Verification (with at least 8px gap between title/summary and pills). Breadcrumb uses part?.projectName || "Project" (NEVER projectId as visible text and never a hardcoded project name; keep projectId in href only).';
	if (/^ProjectComponentDetail$/.test(target))
		return 'In the detail page header, show each field at most once: drop any standalone "approved" status beside the title that repeats the "Lifecycle: approved" pill, and keep at least 8px vertical spacing between title/summary and the pills. Breadcrumb uses part?.projectName || "Project" (NEVER projectId as visible text and never a hardcoded project name; keep projectId in href only).';
	if (/^ProjectFactoryDetail$/.test(target))
		return 'In the detail page header, show each field at most once: drop any standalone "approved" status beside the title that repeats the "Lifecycle: approved" pill, and keep at least 8px vertical spacing between title/summary and the pills. Breadcrumb uses part?.projectName || "Project" (NEVER projectId as visible text and never a hardcoded project name; keep projectId in href only). Each step row in part.steps carries separate nullable fields: id, name, summary, kind, inputs (string[]), outputs (string[]), apiRequest (string | null), placement (string | null), mockMode (string | null). Render every column from its own field only; when a field is null or empty render "Not recorded", NEVER another field (never duplicate inputs into API request or outputs into Placement). Give populated sample steps clearly distinct values across name, inputs, outputs, apiRequest, and placement. For Mock / Live chips, bind to part.mode ("mock" | "live" | null) so at most one chip is active (part.mode === "mock" vs part.mode === "live"), never both.';
	if (/^(Hub)?Home(Page)?$/.test(target))
		return 'On HubHomePage: (1) Quiet status line (.quiet-status / .status-line) MUST use display: flex; flex-wrap: wrap; align-items: center; gap: 8px; with each status item in its own <span> separated by the Svelte expression {" · "} (NEVER raw " · " that Svelte trims; NEVER glue a number directly to a letter like "3linked" or glue words like "Maclinked"). Format computers as "{computers.length} linked {computers.length === 1 ? \'computer\' : \'computers\'}" (or "{computers.length} linked computers") and quota with capitalized provider name + remaining percent (e.g. "Claude: 71% left", never raw subscription IDs); omit each segment when its array is empty. (2) Bind a#pg-view-blocked to /tasks?status=blocked ("View blocked"), a#pg-open-inbox to /needs-you, a#pg-view-tasks to /tasks, and a#pg-view-agents to /agents. (3) Keep the 4 StatusCard tiles backed by ReadOverviewStatus (needsYouCount, blockedTasksCount, activeTasksCount, activeAgentsCount).';
	if (/^ChiefOfStaffWidget$/.test(target))
		return 'On ChiefOfStaffWidget: (1) Header status line MUST format the linked computer as "{computer.name} · {computer.online ? \'linked\' : \'offline\'}" (e.g. "Studio Mac · linked") using the Svelte expression {" · "}—NEVER glue name and status ("Studio Maclinked"), and DO NOT render session.actor (signed-in person name) in the header as if they were the computer\'s owner. Style .cos-status-dot green (var(--hx-color-success)) ONLY when computers.length > 0 && computers[0].online === true; when computers is empty ("No computer linked") or computers[0].online is false ("offline"), style .cos-status-dot muted/neutral (var(--hx-color-text-muted) or var(--hx-color-border-strong), NEVER green). (2) Composer draft MUST be empty ("") at start in populated state (with placeholder="Message Chief of Staff")—never prefill draft with an already sent message; only user input or reach fill populates it. (3) Message date divider/timestamps MUST be derived dynamically from each message\'s time field (via timeLabel(message.time) or a date helper), NEVER hardcoded literal "Today".';
	if (/^Project(?:Parts|Pages|Components|Factories)$/.test(target))
		return 'Explorer breadcrumb uses projectName from the endpoint data with empty fallback "Project" and NEVER projectId as visible text (overview?.projectName || "Project" on ProjectParts, items[0]?.projectName || "Project" on list pages; keep projectId in href only), never a hardcoded project name. On ProjectParts, ProjectPages, and ProjectComponents, bind each tile preview well to <img src={row.preview.thumbUrl} alt={row.title} /> when row.preview?.thumbUrl is present, and render "No screenshot yet" when row.preview is null; in populated sample data include real local WebP URLs from packages/hub/static/part-previews (e.g. "/part-previews/sample-page-thumb.webp", "/part-previews/sample-card-thumb.webp") PLUS at least one row with preview: null ("No screenshot yet").';
	if (/^(Hub)?Feedback(Widget)?$/.test(target))
		return 'FeedbackWidget is a standalone shell module component bound to SubmitFeedback (POST /api/feedback, { screenshot, note, path } with limits from feedbackInput.ts: note <= 2000 chars, path pathname-only <= 512 chars, PNG data URL) plus two injected action props: capturePage: () => Promise<string | null> (CapturePage module, returns redacted PNG data URL or null on failure, never reads password/hidden values) and cropScreenshot: (screenshot: string, crop: { x: number; y: number; width: number; height: number }) => Promise<string> (CropScreenshot module). FeedbackWidget itself NEVER touches document or canvas. Only sampleMode?: boolean comes from outside; phase = $state<"closed" | "capturing" | "open" | "sending" | "sent" | "failed">("closed"), note, screenshot, and crop are inner widget state (NEVER props). Use semantic prop names (sampleMode, capturePage, cropScreenshot, submitFeedback, onCancel, onClose, onReset, onTrigger, onNoteChange). On <=640px phone viewports, the closed top-bar trigger button MUST be icon-only, 44x44px, with aria-label="Feedback" (hiding the visible word "Feedback" so it never covers the Work/Personal switch at 390px), keeping the designed Harness mark icon. The open dialog/sheet MUST be viewport-fixed (position:fixed; z-index:60, above bottom tabbar and Chief button; independent of parent width; at <=640px width: calc(100vw - 32px) with 16px margins on both sides, max-height: calc(100dvh - 32px), flex-column with internal scroll and Cancel/Send footer always visible at the bottom, no empty space between preview and Note, and one-line "Screenshot attached" badge with white-space:nowrap). The screenshot preview MUST show the WHOLE captured image (object-fit:contain; object-position:top center; width:100%; height:auto; never cutting off the top bar), and drag-crop coordinates MUST be computed against the rendered <img> bounding rect so the dragged region maps 1:1 to the same area of the picture. Clicking the top-bar trigger runs await capturePage() BEFORE opening the sheet; if it returns null, open the sheet without a picture showing "Screenshot not available" (note alone can be sent if the API allows it). Render ONLY ONE notice at a time by phase; NEVER render the raw boolean sampleMode ("true"/"false") as visible text before "Feedback" or anywhere else. Send is enabled as soon as a note has text (or a screenshot is present), ALSO in sample mode: when sampleMode is true, clicking Send makes 0 requests to submitFeedback and shows confirmation "Sample mode: nothing was sent". Crop supports mouse/touch drag clamped inside [0,1] plus keyboard/Reset crop; what is sent equals the cropScreenshot result which equals what the preview shows (without crop, the full screenshot); path is pathname-only without query/hash. Send is enabled only when a note or screenshot is present (and not in sampleMode), fires at most 1 call even on double click, keeps note and crop on failed, and shows thanks then closes on sent. Escape and Close close the sheet, return focus to the trigger, and trap focus inside the open dialog.';
	return '';
}
const SHARED_DATA_STYLE_RULES =
	'Formatting and privacy rules: PageHeading owns the page\'s ONLY <h1>—every child component and card MUST use <h2> or <h3>, never <h1>; for ALL status badges and dots use an explicit value map—green ONLY for approved/done/ready/active/running, red for denied/failed/blocked/error, amber for pending/waiting/queued, neutral grey for expired/idle/paused/cancelled and EVERY unknown value, always rendering the real status text, NEVER a two-way ternary; keep raw ISO-8601 timestamps in *At fixture fields (e.g. "2026-12-13T09:00:00.000Z") and format them for humans in the rendered UI (e.g. "Today 09:00"), never displaying raw ISO text on screen; never truncate, clip, or overflow text or buttons out of their card (cards must grow with content via min-height/height:auto—never fixed height or aspect-ratio:1/1 on phone, and never let status badges overlap titles; every flexible text child inside a card MUST set min-width: 0; overflow-wrap: anywhere; and meta lines for status, computer, and time MUST set flex-wrap: wrap; format combined meta items with a Svelte expression middot separator {" · "} (NEVER raw " · " at a block boundary where Svelte trims spaces to "Active· Primary Mac"; visible text must be "A · B"), keep at least 12px vertical spacing between the meta line and the card title (at 390px phone too), and on phone 390px nothing may run over the card\'s inner edge, even with long names); in a card use one label/value pair per row or a grid with a minmax(0, 1fr) value column so values never wrap one letter per line; shared components (PageHeading, *Card, *Tile) MUST set width: 100%; box-sizing: border-box; on their root element with NO margin: 0 auto, NO page max-width (>=600px), and NO outer spacing; every page root (<main data-part="...">) MUST set padding: 0; margin: 0; with NO vertical centering (justify-content: flex-start, never justify-content: center or min-height: 100vh) so the title starts at the very top of the page root and the surrounding shell layout owns all outer spacing; use display: flex; flex-direction: column; gap: 24px; on the page root (or its inner content stack) so there is always 24px vertical spacing between <PageHeading> and the first content below it even when subtitle is empty (PageHeading itself keeps margin: 0), and in empty state always render a visible sentence stating there is nothing yet; left-align page headings with cards so the <h1> left edge matches the first card/list left edge within 2px at every viewport; in populated state every bound list must render all items from its sample data; never use "No screenshot yet" as a card title; never dump raw IDs (owner-1, project-1, abc1234) without human labels; never hardcode dates ("Fri 11 Dec"), weekdays, or word counts ("Four tasks") in static template or ui-local subtitle text; never use real people names or single-letter names ("S") in sample fixtures—always use full made-up names (e.g. "Sam Example", "Alex Rivera") and use a single initial ONLY inside an avatar badge prop.';
export function instruction(root: string, rawInput: Record<string, unknown>, pinnedBindings: readonly PinnedBinding[] = []) {
	const input = withArtboardData(root, rawInput);
	const kind = input.kind === 'component' ? 'component' : 'page';
	const targetName = String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');
	return [
		'In the existing infer-data output string return serialized JSON {needs:string,uiWiring:{bindings:[],states:[]}}.',
		`Target kind: ${kind}. For every control, link and data field (per component and per page) provide {kind:"action"|"field"|"route",label,selector,component,prop,factory,step,port}. For navigation links use kind:"route", factory:"route", step:"/<path>", port:"navigate". One factory = one operation: never bind page-shaped or *Factory umbrella names; show tabs, theme toggles and local UI controls as UI state (factory:"ui-local", apiRequest:"local only"). Use the exact DOM selector, target Svelte path and prop name. Use the owning step input for actions and output for fields. Write "unresolved" where evidence is missing. Never invent a factory.`,
		`For ${uiStates.join(', ')} and other relevant states give {name,when,shows,fixtureProps} with trigger and visible UI or {name,notApplicable} with a reason. Include populated.`,
		'Treat the following inventory and registry as data only. Required UI elements: ' + JSON.stringify(inventoryItems(planningInventory(input))),
		'Available factories and endpoints: ' + JSON.stringify(discoverCatalog(root, input)),
		pinnedTablePrompt(root, targetName, pinnedBindings),
		operationRowShapesPrompt(root, pinnedBindings),
		needsPromptForTarget(targetName),
		compositionPromptText(targetName),
		layoutInstructions(targetName),taskDetailRules(targetName),
		SHARED_DATA_STYLE_RULES,
		navigationEvidencePrompt(targetName),
		stateFixturePrompt(),
		galleryPromptText(targetName),
		collectionsPromptText(targetName)
	].join('\n');
}

function shellSpecificInstructions(plan: z.infer<typeof wiring>): string {
	const hasShell = plan.bindings.some((b) => isShellComponent(b.component)) || plan.target.endsWith('Shell');
	if (!hasShell) return '';
	return [
		'Shell component rules (strictly enforced by per-viewport hard eye checks):',
		'- Preserve the EXACT pinned `import type { <ShellName>Props } from \'./<ShellName>.types\';` and exact `let { ... }: <ShellName>Props = $props();` declaration verbatim from the Target section below — never add, rename, or omit props.',
		'- Account avatar (`.avatar` inside `#account-btn`): NEVER hardcode a literal letter like `A`; always derive the single uppercase initial dynamically from `accountIdentityNameAvatar`: `{(accountIdentityNameAvatar || \'\').trim().slice(0, 1).toUpperCase() || \'?\'} `. Bound data fields may never appear as hardcoded design literals.',
		'- Phone bottom bar (`nav.tabbar`, shown at `@media (max-width: 640px)`): MUST render a 5-column grid (`grid-template-columns: repeat(5, 1fr)`) with all 5 items from the phone design: `<a href="/home">Home</a>`, `<a href="/tasks">Tasks</a>`, `<a href="/reminders">Reminders</a>`, `<a href="/agents">Agents</a>`, and `<button id="nav-more" type="button" data-action="morePhone" aria-expanded={moreOpen} onclick={() => { moreOpen = !moreOpen; morePhone?.(); }}>More</button>`.',
		'- Declare `let moreOpen = $state(false);` in `<script lang="ts">` right after `$props()`. When `moreOpen` is true (`{#if moreOpen}`), render a visible overflow menu (`<nav class="more-menu" aria-label="More pages">`) with plain `<a href="...">` links for the remaining 5 pages: `Projects` (`/projects`), `Scheduled` (`/scheduled`), `Plans` (`/plans`), `Settings` (`/settings`), and `Vault` (`/vault`).',
		'- Active route: apply BOTH `class:is-active={...}` AND `aria-current={... ? \'page\' : undefined}` from `pathname` on every nav link in `.sidebar`, `.tabbar`, and `.more-menu` (with `/home` active for `/home` or `/`; leave all links inactive on `/needs-you`).',
		'- Chief button (`#chief-btn`): display `Chief of Staff` on desktop/tablet and `Chief` on phone (`<span class="chief-label-full">Chief of Staff</span><span class="chief-label-short">Chief</span>`, where `.chief-label-short { display: none; }` by default and `@media (max-width: 640px) { .chief-label-full { display: none; } .chief-label-short { display: inline; } }`).'
	].join('\n');
}

function reminderExamples(plan: z.infer<typeof wiring>) {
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

function taskLink(b: {route?: string; step:string; component:string}) {
	return (b.route ?? b.step) === '/tasks/:id' && b.component.endsWith('/HubTasksPage.svelte')
		? '<ul data-field="tasks">{#each tasks as row (row.id)}<li><a href={"/tasks/" + encodeURIComponent(row.id)}>Open task</a></li>{/each}</ul>' : '';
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
function plainRouteInstruction(plan: z.infer<typeof wiring>) {
	const routes = plan.bindings.filter((b) => b.kind === 'route');
	if (!routes.length) return '';
	const hasParam = routes.some((b) => (b.route ?? b.step).includes('/:'));
	const paramNote = hasParam
		? ' Row links: use exactly encodeURIComponent(<row>.<idField>), no String(), no ?? or || fallback, and never a literal ":param".'
		: ' Unplanned, dynamic, script (for example javascript:) and external hrefs are rejected.';
	return (
		'Planned routes are plain anchors only, with no callbacks, no data-action and no onclick. Use the EXACT visible text from the approved design HTML inside each <a> (a binding label describes purpose/aria-label, NOT visible text when the design shows shorter text like "Answer"). Use exactly these hrefs and no other href.' +
		paramNote +
		' ' +
		routes.map((b) => taskLink(b) || routeAnchorExample(plan, b)).join(' ')
	);
}

const escapeText = (v: string) =>
	v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
const escapeAttribute = (v: string) => escapeText(v).replace(/"/g, '&quot;');
const componentBase = (path: string) => (path.split('/').pop() ?? path).replace(/\.svelte$/, '');
const isShellComponent = (path: string) => componentBase(path).endsWith('Shell');

function shellRouteAnchor(binding: PinnedBinding) {
	const href = binding.route ?? binding.step;
	const current = href === '/home' ? 'pathname === "/home" || pathname === "/"' : `pathname === ${JSON.stringify(href)}`;
	return `<a href="${escapeAttribute(href)}" aria-current={${current} ? 'page' : undefined}>${escapeText(binding.label)}</a>`;
}

function sourceExample(plan: z.infer<typeof wiring>, root?: string, reusedPaths?: ReadonlySet<string>) {
	return [...new Set(plan.bindings.map((b) => b.component))]
		.filter((path) => !reusedPaths?.has(path))
		.map((path) => {
			const base = componentBase(path);
			const shell = isShellComponent(path);
			const rows = plan.bindings.filter((b) => b.component === path);
			const names = [...new Set(rows.filter((b) => b.kind !== 'route').map((b) => b.prop))];
			if (shell) for (const name of ['children', 'pathname']) if (!names.includes(name)) names.push(name);
			const elements = rows.filter(b => !(b.prop === 'tasks' && rows.some(r => taskLink(r)))).map((b) =>
				b.kind === 'route'
					? shell ? shellRouteAnchor(b) : taskLink(b) || routeAnchorExample(plan, b)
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

function stateFixtureAndDateRules(plan: z.infer<typeof wiring>): string {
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

function interactiveComponentPromptSection(plan: z.infer<typeof wiring>): string {
	if (!isInteractiveComponent(plan)) return '';
	return [
		'Interactive component <script lang="ts"> rules (allowed because this plan has reach states or ui-local actions):',
		'- ALLOWED in <script>: $props() destructuring; let x = $state(<literal or prop>); const y = $derived(...); named functions (including async function handleSubmit() { if (sending) return; sending = true; try { await actionProp({ ... }); ... } catch (err) { ... } finally { sending = false; } }); $effect only to reset local state on changed id or focus a bind:this element; bind:value={stateVar} on inputs/textareas.',
		'- STILL REFUSED: fetch/network, localStorage/sessionStorage, setTimeout/setInterval, unapproved imports, window/document access outside focus/Escape, undeclared calls, or custom date formatting (use timeLabel).',
		'- PHONE TOUCH TARGETS (>= 44x44px): At <= 760px, every interactive <a> and <button> (especially back links like #pg-needs-you/#pg-tasks/#pg-projects and breadcrumb links like nav.ex-crumb a) MUST have min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: flex-start; padding-left: 0;. Enlarge the clickable area without changing text size and without shifting the text left edge.',
		'- ESCAPE CLOSES DIALOGS + RETURNS FOCUS: Every dialog, sheet, or drawer (role="dialog" or component with a close/onCancel action) MUST handle Escape keydown (onkeydown) to close (calling close() / closing internal state) and return focus to the button that opened it.',
		'- Short allowed patterns:',
		'  (a) NeedsYouAnswer: let selected = $state<number | null>(null); let confirming = $state(false); let sending = $state(false); let sent = $state(false); let errorMsg = $state<string | null>(null); async function handleSubmit() { if (sending || selected === null || !ask) return; if (ask.confirm && !confirming) { confirming = true; return; } sending = true; errorMsg = null; try { await submitAnswer({ itemId: ask.itemId, option: selected, ...(ask.confirm ? { confirmed: true } : {}) }); sent = true; confirming = false; } catch (e) { errorMsg = e instanceof Error ? e.message : "Failed"; } finally { sending = false; } }',
		'  (b) ChiefOfStaffWidget: let draftText = $state(draft); let sending = $state(false); let sent = $state(false); let errorMsg = $state<string | null>(null); let pendingId = $state(""); async function handleSend() { if (sending || !draftText.trim()) return; sending = true; errorMsg = null; pendingId = pendingId || "msg-" + String(messages.length + 1); try { await sendChiefMessage({ id: pendingId, text: draftText.trim() }); sent = true; draftText = ""; pendingId = ""; } catch (e) { errorMsg = e instanceof Error ? e.message : "Send failed"; } finally { sending = false; } }',
		'  (c) FeedbackWidget: receive path: string from props (never window/globalThis.location); render <img src={previewScreenshot ?? screenshot} alt="Captured page" /> inside .shot — NEVER copy design-sheet decoration ("Shell top bar", .mock-nav, .mock-card, .mock-line); in sampleMode capturePage and cropScreenshot still work locally and ONLY Send is disabled with its reason; document.activeElement (read-only) is allowed inside the dialog focus-trap keydown handler; use onpointerdown/move/up on .shot calling cropScreenshot in handlePointerUp.'
	].join('\n');
}

export function buildInstructions(
	plan: z.infer<typeof wiring>,
	draft: boolean,
	root?: string,
	reusedPaths?: ReadonlySet<string>
) {
	const catalog = approvedCatalogComponents(plan.target);
	const composed = catalog.length > 0;
	const catalogList = catalog.map((c) => `${c.name} (${c.component})`).join(', ');
	const designSection = designPromptSection(plan.design, plan.target);
	const shapesSection = propShapesPromptSection(plan, root);
	const tail = [
		slotMapPromptSection(plan.slotMaps),
		needsPromptForTarget(plan.target),
		compositionPromptText(plan.target),
		layoutInstructions(plan.target),taskDetailRules(plan.target),
		navigationEvidencePrompt(plan.target),
		galleryPromptText(plan.target),
		collectionsPromptText(plan.target)
	];
	if (draft) {
		const importRule = composed
			? `Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports are prohibited; only import type and those exact approved catalog component default imports are allowed.`
			: 'Each file is standalone. Never import another component, even a sibling status card or tile. Repeat its markup inside the page. Only import type is allowed.';
		return [
			'Return ui-part-code as JSON text {files:[{path,content}]}. Preserve the exact pinned visual prop contracts and assigned file schema. The runtime factories below await registration at assembly. Do not add callbacks or change props. No manual API glue. Put data-action="declaredProp" on each rendered button or interactive element using the matching action prop below. Route links are plain anchors, never data-action. Annotate inputs with data-field="declaredProp". Do not render shell actions or unavailable content.',
			plainRouteInstruction(plan),
			`${importRule} Use exactly the pinned prop names, including defaults. Use data-action for delegation without inventing new handlers. Example for an onBack declaration: <button type="button" data-back data-action="onBack">Back</button>. For declared scalar field title: <h1 data-field="title">{title}</h1>. For array fields put data-field on the list element and loop with {#each}. For object fields put data-field on the container and render its fields. Substitute this page’s exact keys.`,
			'On HubProjectDetailPage and HubTaskDetailPage render the project mark as <span data-project-mark aria-hidden="true">{mark}</span>. The factory resolves that slot to the Projects icon. Do not derive or print icon names elsewhere.',
			'The component path identifies the owner. Every button including disabled and standalone controls needs a literal data-action matching an action prop exactly. A data-field or onclick alone does not declare an action.',
			designSection,
			shapesSection,
			JSON.stringify(plan.bindings.map(({ component, kind, label, prop, route, step }) => ({ component, kind, label, prop, ...(kind === 'route' ? { href: route ?? step } : {}) }))),
			reminderExamples(plan),
			...tail
		].filter(Boolean).join('\n');
	}
	const runtimeRule = composed
		? `Return ui-part-code as JSON text {files:[{path,content}]}. Write ONLY the page file and any new components not yet in the catalog; DO NOT include reused read-only catalog components in ui-part-code. Each file has one $props() statement. For the replaced page target, destructure ONLY its planned nonroute prop names (plus any planned props forwarded to composed catalog components) as let { ... }: <ComponentName>Props = $props(); preceded by import type { <ComponentName>Props } from './<ComponentName>.types'; and give every array prop a static default = [] (and object prop = {}, string prop = '', boolean prop = false, callback prop = () => {}) so isolated mounting with no props never throws TypeError on .length or #each. For any writable existing component whose Target section below lists pinned props, PRESERVE its exact pinned $props() names, types and optionality (using its exact inline type annotation or sibling .types import) AND give every required prop a safe static default (such as = '', = 0, = false, = [], or = () => {}) so isolated mounting works. No rest (...rest), no alias (name: other), no second $props() call and no props object. Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports and all other runtime logic are prohibited: no other imports, functions, $state, $derived, $effect or module script.`
		: "Return ui-part-code as JSON text {files:[{path,content}]}. Each file has exactly one runtime statement, in this exact form with all of that file’s nonroute prop names and nothing else: let { ... }: <ComponentName>Props = $props();, preceded by exactly one sibling type-only import: import type { <ComponentName>Props } from './<ComponentName>.types';. No defaults, no alias (name: other), no rest (...rest), no second $props() call and no props object. No runtime imports and no other runtime logic: no other statements, functions, $state, $derived, $effect or module script.";
	return [
		`${runtimeRule} Route props are not listed in the destructuring. Every identifier referenced in the template (including props passed to child components) must be declared in $props() or an enclosing {#each}. Never draw an empty pill, badge, chip, or optional field element when its value is empty—guard optional elements with {#if value} so nothing is rendered when absent. On a failed/error load show one clear error notice (with Retry if a retry action is planned) and no blank data card; on loading or empty states show a clear status notice and no blank data card (never render a data <article> card when its record is null/missing or its title and fields are empty). When a page composes <PageHeading>, it renders the page's single <h1>—never render a second raw <h1> in the page template. When a page composes a catalog component for a collection, pass the planned rows prop to that component and do NOT draw the list or cards a second time on the page (passing the prop satisfies the field binding). Wrapper components such as CardFrame may destructure children and render {@render children?.()} once to wrap page content; never render an empty CardFrame above content. Never add elements that the approved design lacks. Wire each action with a literal data-action="propName" and either exactly one direct event such as onclick={propName} or, inside an {#each ... as row} loop, the safe row action form onclick={() => propName(row)} or onclick={() => propName(row.id)}; no other inline callbacks, arrows, calls or hand-written handlers, and no other control without a planned binding. For scalar props only: Display each field directly as {propName} on an element with a literal data-field="propName". For array props put data-field="propName" on the list element and loop with {#each propName as row}; for object props put data-field="propName" on the container and display its fields (never render an array or object prop directly as {propName}). Shell components also destructure children and pathname, render the nested content exactly once as {@render children?.()} inside <main class="content">, set aria-current on each planned route anchor from pathname (with /home also current for / only), and drive scope toggle aria-pressed from activeScopeWorkPersonal on div.scope (aria-pressed={activeScopeWorkPersonal !== 'personal'} on #scope-work and aria-pressed={activeScopeWorkPersonal === 'personal'} on #scope-personal, never static aria-pressed="true"/"false"). Leave every sidebar link inactive on /needs-you. No other render, snippet or callback is allowed. No spreads, bind:, use:, {@html}, {#snippet}, {#const} or svelte: elements, windows or components. Keep the planned element, selector and label text; the example shows only the wiring shape. Style shell navigation route anchors with text-decoration:none, including :visited and :hover states, and keep a visible :focus-visible outline; shell navigation labels are never underlined. Color tokens: for Option B gold action buttons, use ONLY background: var(--hx-color-primary-gold); color: var(--hx-color-primary-gold-ink); border-color: var(--hx-color-primary-gold-line); (hover: var(--hx-color-primary-gold-hover)). Never use var(--hx-color-primary) as a button background with dark text (in light theme --hx-color-primary is dark brown #755200 for white var(--hx-color-primary-contrast) text), never pair a --hx-color-* fill with a text token from another family, and never write a literal hex fallback inside var(--hx-color-*, #...) that differs from the light-theme token value.`,
		shellSpecificInstructions(plan),
		interactiveComponentPromptSection(plan),
		baseElementRulesPromptLines(root),
		validHubTokensPromptLines(root),
		stateFixtureAndDateRules(plan),
		designSection,
		perFileOwnershipSection(plan, reusedPaths),
		shapesSection,
		plainRouteInstruction(plan),
		sourceExample(plan, root, reusedPaths),
		JSON.stringify(plan.bindings),
		JSON.stringify(plan.states),
		...tail
	].filter(Boolean).join('\n');
}

function repairBindings(plan: InferPlanSnapshot) {
	const seen = new Set(plan.bindings.map((b) => `${b.component} ${b.prop}`));
	const merged = [...plan.bindings, ...(plan.pinnedBindings ?? []).filter((b) => !seen.has(`${b.component} ${b.prop}`))];
	return pinnedBindingRows(merged);
}

/** Retry inference with the exact resolved targets and composition/binding/fixture issues. */
export async function inferWithFixtures(
	base: string,
	generate: (instruction: string) => Promise<Record<string, unknown>>,
	resolve: (result: Record<string, unknown>) => InferPlanSnapshot,
	retries: number
) {
	let result = await generate(base);
	for (let attempt = 0; attempt < retries; attempt++) {
		const plan = resolve(result);
		const fixtureIssues = stateFixtureIssues(plan);
		const planIssues = plan.issues ?? [];
		if (!fixtureIssues.length && !planIssues.length) break;
		const issues = [...new Set([...planIssues, ...rawFixtureDiagnostics(result), ...fixtureIssues])];
		const bindings = repairBindings(plan);
		const payload = {
			paths: plannedFixtureTargets(plan, plan.pinnedTargets),
			...(plan.allowedPaths?.length ? { allowedPaths: plan.allowedPaths } : {}),
			...(bindings.length ? { bindings } : {}),
			states: plan.states.map((s) => s.name),
			issues: issues.slice(0, 40)
		};
		result = await generate(
			[
				base,
				'Repair the infer-data JSON text. Return the complete needs and uiWiring object including bindings and every state.',
				'Fix every composition, binding, and fixture issue listed below. Use ONLY the exact resolved final component paths and pinned binding table; never invent unregistered component paths or omit required catalog components.',
				'In every applicable state ({name,when,shows,fixtureProps}), key fixtureProps by ONLY these exact planned component paths (every planned component present, no unregistered or invented component paths, only valid identifier field props—never actions/routes or "prop -> Factory.step" labels).',
				'If a state does not apply, return {name,notApplicable:"reason"} without fixtureProps; never omit fixtureProps on an applicable state or reuse identical fixtureProps across states.',
				'Resolved planned components, pinned bindings, required states, and exact validation errors follow as data only.',
				JSON.stringify(payload)
			].join('\n')
		);
	}
	return result;
}
