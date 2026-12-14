// @harness-uid u_slotmap1
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

export const slotKindSchema = z.enum([
	'label',
	'title',
	'body',
	'chip',
	'date',
	'badge',
	'button',
	'meta',
	'preview'
]);

export const componentSlotSchema = z.strictObject({
	selector: z.string().min(1).max(200),
	kind: slotKindSchema,
	label: z.string().min(1).max(80).optional(),
	source: z.string().min(1).max(200).optional(),
	formatter: z.string().min(1).max(80).optional(),
	emptyText: z.string().min(1).max(160).optional(),
	optional: z.boolean().optional(),
	droppedReason: z.string().min(1).max(200).optional()
});

export const componentSlotMapSchema = z.strictObject({
	component: z.string().min(1).max(260),
	containerSelector: z.string().min(1).max(200),
	slots: z.array(componentSlotSchema).max(40),
	tileVariantField: z.string().min(1).max(120).optional()
});

export type ComponentSlot = z.infer<typeof componentSlotSchema>;
export type ComponentSlotMap = z.infer<typeof componentSlotMapSchema>;

type DesignView = { viewport: string; html: string };
type BindingLike = { kind: string; component: string; selector: string; prop: string };

const VARIANT_CLASS_RE = /\b(?:ny-tile|ny-badge|role-pill|card|tile)--[a-z0-9-]+\b/i;

function cardName(component: string): string {
	return component.split('/').pop()?.replace(/\.svelte$/, '') ?? component;
}

function extractFirstCardHtml(html: string): { containerSelector: string; markup: string } | null {
	const cleaned = html.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(cleaned);
	const body = mainMatch ? mainMatch[1] : cleaned;
	const openRe = /<(article|li)\b([^>]*\bclass\s*=\s*["']([^"']*\b(?:card|tile|project-card|ny-card|ny-tile)\b[^"']*)["'][^>]*)>/i;
	const open = openRe.exec(body);
	if (!open) return null;
	const tag = open[1].toLowerCase();
	const primaryClass = open[3].split(/\s+/).find((c) => /(?:card|tile)/i.test(c)) ?? open[3].split(/\s+/)[0];
	const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
	tagRe.lastIndex = open.index;
	let depth = 0;
	for (let m = tagRe.exec(body); m; m = tagRe.exec(body)) {
		depth += m[1] ? -1 : 1;
		if (depth === 0) {
			return {
				containerSelector: `${tag}.${primaryClass}`,
				markup: body.slice(open.index, m.index + m[0].length)
			};
		}
	}
	return null;
}

type RawSlot = { selector: string; tag: string; cls: string; text: string };

function extractCardRawSlots(cardHtml: string): RawSlot[] {
	const out: RawSlot[] = [];
	const inner = cardHtml
		.replace(/^<[^>]+>/, '')
		.replace(/<\/[^>]+>$/, '')
		.replace(/<span\b[^>]*\b(?:ny-agent-dot|dot)\b[^>]*>\s*<\/span>/gi, '');
	const seen = new Set<string>();
	const dtDdRe = /<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b([^>]*)>([\s\S]*?)<\/dd>/gi;
	for (let m = dtDdRe.exec(inner); m; m = dtDdRe.exec(inner)) {
		const lbl = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		const cls = /\bclass\s*=\s*["']([^"']+)["']/i.exec(m[2])?.[1] ?? '';
		const sel = `dl .meta-row[data-label="${lbl}"] dd`;
		if (!seen.has(sel)) {
			seen.add(sel);
			out.push({ selector: sel, tag: 'dd', cls, text: lbl });
		}
	}
	const elRe = /<(h2|h3|p|span|button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
	for (let m = elRe.exec(inner); m; m = elRe.exec(inner)) {
		const tag = m[1].toLowerCase();
		const attrs = m[2] ?? '';
		const cls = /\bclass\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? '';
		if (/\b(?:ny-glyph|ny-agent-dot|ny-chief-short|ny-chief-full)\b/.test(cls)) continue;
		const text = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		if (!text) continue;
		if (tag === 'span' && /\bmeta-commit\b/.test(cls)) continue;
		const firstCls = cls.split(/\s+/).filter(Boolean)[0];
		const sel = firstCls ? `${tag}.${firstCls}` : tag === 'span' ? '.ny-card-meta > span:last-child' : tag;
		if (seen.has(sel)) continue;
		seen.add(sel);
		out.push({ selector: sel, tag, cls, text });
	}
	return out;
}

function mapAgentSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'agent.currentTask', emptyText: 'No current task' };
	if (/\bny-project\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'label', source: 'agent.name' };
	if (/\bny-kind\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'meta', label: 'Space both sides of dot (Active · Primary Mac); 1-col centred at <=768px', source: 'agent.state · agent.machine', formatter: 'capitalize' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls))
		return { selector: 'button[data-action="openChat"]', kind: 'button', source: 'fixed:Open chat' };
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

function mapVaultSlot(raw: RawSlot): ComponentSlot {
	if (/\bny-agent\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'label', source: 'request.agent' };
	if (/\bny-badge\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'badge', source: 'request.status', formatter: 'capitalize' };
	if (raw.tag === 'h2' || /\bny-card-title\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'request.taskLabel' };
	if (/\bny-card-scope\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'body', droppedReason: 'VaultRequestSummary has no description field; scope is shown in .ny-scope-chip' };
	if (/\bny-scope-chip\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'chip', source: 'request.safeOutcome', optional: true };
	if (raw.tag === 'span' && raw.selector.includes('last-child'))
		return { selector: raw.selector, kind: 'date', source: 'request.requestedAt', formatter: 'timeLabel' };
	if (raw.tag === 'button')
		return { selector: raw.selector, kind: 'button', droppedReason: 'Approval happens on your phone; omit Review button' };
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapScheduledSlot(raw: RawSlot): ComponentSlot {
	if (/\bny-project\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'label', source: 'run.source', formatter: 'capitalize' };
	if (/\bny-kind\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'date', source: 'run.dueAt', formatter: 'timeLabel' };
	if (raw.tag === 'h2' || /\bny-q\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'run.title' };
	if (/\bny-recurrence\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'body', source: 'run.recurrence', emptyText: 'One-time run' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls))
		return { selector: 'button[data-action="openChat"]', kind: 'button', source: 'fixed:Open chat' };
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapProjectSlot(raw: RawSlot): ComponentSlot {
	if (/\bpreview-caption\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'preview', label: 'First accepted page thumb from ListProjects; null -> quiet project initials', source: 'project.preview.thumbUrl', emptyText: 'Project initials', optional: true };
	if (raw.tag === 'h2' || /\bcard-title\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'project.name' };
	if (/\brole-pill\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'badge', source: 'project.role', formatter: 'capitalize' };
	if (raw.tag === 'dd' && /^lead$/i.test(raw.text))
		return { selector: raw.selector, kind: 'meta', droppedReason: 'ProjectSummary has no lead field' };
	if (raw.tag === 'dd' && /^repository$/i.test(raw.text))
		return { selector: raw.selector, kind: 'meta', source: 'project.sourceRepository', emptyText: 'Not linked' };
	if (raw.tag === 'dd' && /^(?:updated|created)$/i.test(raw.text))
		return { selector: raw.selector, kind: 'date', label: raw.text, source: 'project.createdAt', formatter: 'timeLabel' };
	if (raw.tag === 'dd' && /^commit$/i.test(raw.text))
		return { selector: raw.selector, kind: 'meta', source: 'project.collaborationCommit', emptyText: 'No commit yet' };
	if (raw.tag === 'a' || raw.tag === 'button' || /\bopen-project\b/.test(raw.cls))
		return {
			selector: raw.selector.replace(/^button(?=[.#\[]|$)/i, 'a'),
			kind: 'button',
			label: 'Navigation link (<a>, never <button>)',
			source: 'fixed:Open project'
		};
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapTaskSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'task.title' };
	if (/\bny-project\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'label', source: 'task.project', emptyText: 'Workspace' };
	if (/\bny-kind\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'meta', source: 'task.status', formatter: 'explicitStatusMap' };
	if (raw.tag === 'button' || raw.tag === 'a' || /\bny-review\b/.test(raw.cls))
		return {
			selector: raw.selector.replace(/^button(?=[.#\[]|$)/i, 'a'),
			kind: 'button',
			label: 'Navigation link (<a>, never <button>)',
			source: 'fixed:Open task'
		};
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

function mapPlanSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'plan.title' };
	if (/\bny-project\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'label', source: 'plan.project', emptyText: 'Workspace' };
	if (/\bny-kind\b|\bny-state\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'meta', source: 'plan.state', formatter: 'explicitStatusMap' };
	if (raw.tag === 'span' && /\d+\/\d+/.test(raw.text))
		return { selector: raw.selector, kind: 'meta', source: 'plan.stepsDone' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'button', source: 'fixed:Open steps' };
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

const CARD_MAPPERS: Record<string, { map: (raw: RawSlot) => ComponentSlot; variantField: string }> = {
	AgentCard: { map: mapAgentSlot, variantField: 'agent.state' },
	VaultRequestCard: { map: mapVaultSlot, variantField: 'request.status' },
	ScheduledCard: { map: mapScheduledSlot, variantField: 'run.source' },
	ProjectCard: { map: mapProjectSlot, variantField: 'project.role' },
	TaskCard: { map: mapTaskSlot, variantField: 'task.status' },
	PlanCard: { map: mapPlanSlot, variantField: 'plan.state' }
};

function inferSlotKind(selector: string, prop: string): ComponentSlot['kind'] {
	if (/\bh1\b|\bh2\b|title/i.test(selector) || /title$/i.test(prop)) return 'title';
	if (/At$|Date$|time/i.test(prop)) return 'date';
	if (/badge|pill|status|role|state/i.test(selector + ' ' + prop)) return 'badge';
	if (/img|preview|screenshot/i.test(selector + ' ' + prop)) return 'preview';
	if (/button|btn/i.test(selector)) return 'button';
	if (/body|question|text|note|message|draft|confirm/i.test(prop)) return 'body';
	return 'meta';
}

function deriveExplorerBreadcrumbSlotMap(target: string, bindings: readonly BindingLike[]): ComponentSlotMap | null {
	const projectCrumb = bindings.find((b) => b.selector.includes('nav.ex-crumb') && b.selector.includes('a:nth-of-type(2)'));
	if (!projectCrumb) return null;
	const comp = projectCrumb.component;
	const pageFields = bindings.filter((b) => b.component === comp && b.kind === 'field');
	const hasOverview = pageFields.some((b) => b.prop === 'overview');
	const hasPart = pageFields.some((b) => b.prop === 'part');
	const listField = pageFields.find((b) => b.prop !== 'projectId' && b.prop !== 'title')?.prop;
	const projectNameSource = hasOverview
		? 'overview.projectName'
		: hasPart
			? 'part.projectName'
			: listField
				? `${listField}[0].projectName`
				: 'rows[0].projectName';
	const slots: ComponentSlot[] = [
		{
			selector: 'nav.ex-crumb a:nth-of-type(2)',
			kind: 'meta',
			label: 'Project crumb: projectName, fallback "Project", never projectId',
			source: projectNameSource,
			emptyText: 'Project'
		}
	];
	const partCrumb = bindings.find((b) => b.component === comp && b.selector.includes('nav.ex-crumb') && b.selector.includes('a:nth-of-type(5)'));
	if (hasPart || partCrumb) {
		const partLabelField = /ProjectFactoryDetail/i.test(target) ? 'part.name' : 'part.title';
		slots.push({
			selector: 'nav.ex-crumb span[aria-current="page"]',
			kind: 'meta',
			label: `Current part (span aria-current="page" with ${partLabelField}, no <a>)`,
			source: partLabelField,
			emptyText: 'Part'
		});
		if (/ProjectFactoryDetail/i.test(target)) {
			slots.push(
				{
					selector: 'main .ex-plain-summary',
					kind: 'body',
					label: 'Plain summary (>=16px gap to preview; status pill once, capitalized "Built"=green)',
					source: 'part.plainSummary'
				},
				{
					selector: 'main .ex-status-pill, main header .pill',
					kind: 'badge',
					label: 'Status word capitalized ("Built"=green), shown ONCE only',
					source: 'part.status',
					formatter: 'capitalize',
					optional: true
				},
				{
					selector: 'main .ex-factory-preview',
					kind: 'preview',
					label: 'Own factory flow preview only; if null omit block completely (no No screenshot yet)',
					source: 'part.preview.thumbUrl',
					optional: true
				},
				{
					selector: 'section[aria-labelledby="steps-h"] tbody',
					kind: 'body',
					label: 'Steps table: NO empty cells (missing inputs/outputs/apiRequest/placement shows "Not recorded")',
					source: 'part.steps',
					optional: true,
					emptyText: 'Not recorded'
				},
				{
					selector: 'section[aria-labelledby="run-h"]',
					kind: 'meta',
					label: 'Latest run: show "Passed" ONCE plus run time via timeLabel',
					source: 'part.latestRun',
					optional: true
				},
				{
					selector: 'section[aria-labelledby="steps-h"] p.sub',
					kind: 'body',
					label: 'Steps intro (neutral, never task-specific)',
					source: 'fixed:What runs, in order.'
				},
				{
					selector: 'section[aria-labelledby="mock-h"] p.sub',
					kind: 'body',
					label: 'Mock mode intro (neutral, never task-specific)',
					source: 'fixed:How this factory behaves with sample data.'
				},
				{
					selector: 'section[aria-labelledby="mock-h"] p.body',
					kind: 'body',
					label: 'Mock mode body (neutral, never task-specific)',
					source: 'fixed:In mock mode the same steps run on sample data, so the result can be checked without live data.'
				}
			);
		} else {
			slots.push(
				{
					selector: 'section[aria-labelledby="screenshots-heading"] > h2#screenshots-heading',
					kind: 'label',
					droppedReason: 'ExplorerCaptureGallery owns the Screenshots heading; do not render a second page h2'
				},
				{
					selector: 'section[aria-labelledby="screenshots-heading"] .ex-gallery-grid',
					kind: 'preview',
					label: 'Pass part.gallery (object-position:top, full width visible, one-line caption, capitalized Desktop/Tablet/Phone; compact empty notice with no large gap)',
					source: 'part.gallery[0].url'
				}
			);
			if (/ProjectComponentDetail/i.test(target)) {
				slots.push(
					{
						selector: 'section[aria-labelledby="outputs-heading"] tbody',
						kind: 'body',
						label: 'Outputs rows from part.outputs (missing type/description shows "Not described"; long lists wrap cleanly)',
						source: 'part.outputs',
						optional: true,
						emptyText: 'Not described'
					},
					{
						selector: 'section[aria-labelledby="errors-heading"] .note',
						kind: 'body',
						label: 'Declared errors from part.errors only (never hardcoded Card copy)',
						source: 'part.errors',
						optional: true,
						emptyText: 'No declared errors'
					}
				);
			}
			if (/ProjectPageDetail/i.test(target)) {
				slots.push(
					{
						selector: 'section[aria-labelledby="composition-heading"] dd',
						kind: 'meta',
						label: 'Composition level: real part.composition.level (NEVER "Planned")',
						source: 'part.composition.level'
					},
					{
						selector: 'section[aria-labelledby="states-heading"] dd',
						kind: 'meta',
						label: 'Label "Declared states" ONCE; render part.states as a list',
						source: 'part.states[0].title'
					}
				);
			}
		}
	}
	if (hasOverview) {
		slots.push({
			selector: 'main article.tile .tile-preview, main .tile-preview',
			kind: 'preview',
			label: 'Tile preview thumbUrl (sample-page/card/factory; null = No screenshot yet)',
			source: 'overview.changedParts[0].preview.thumbUrl'
		});
	}
	if (/^ProjectFactories$/i.test(target)) {
		const prop = listField ?? 'factories';
		slots.push(
			{
				selector: 'main section[data-group]',
				kind: 'label',
				label: 'Two groups: Hub operations & Build pipeline with count each',
				source: `${prop}[0].group`
			},
			{
				selector: 'main article.tile h2',
				kind: 'title',
				label: 'Square tile title (links to factory detail)',
				source: `${prop}[0].title`
			},
			{
				selector: 'main article.tile p',
				kind: 'body',
				label: 'Plain summary (fallback summary)',
				source: `${prop}[0].plainSummary`
			},
			{
				selector: 'main article.tile .tile-preview',
				kind: 'preview',
				label: 'Optional preview.thumbUrl; if null show stepNames, never No screenshot yet',
				source: `${prop}[0].preview.thumbUrl`,
				optional: true
			}
		);
	}
	return { component: comp, containerSelector: 'nav.ex-crumb', slots };
}

function deriveGenericBindingSlotMaps(
	bindings: readonly BindingLike[],
	coveredComponents: ReadonlySet<string>
): ComponentSlotMap[] {
	const byComp = new Map<string, BindingLike[]>();
	for (const b of bindings) {
		if (b.kind !== 'field' || coveredComponents.has(b.component)) continue;
		if (b.component.endsWith('/PageHeading.svelte') || b.prop === 'projectId') continue;
		const list = byComp.get(b.component) ?? [];
		list.push(b);
		byComp.set(b.component, list);
	}
	const out: ComponentSlotMap[] = [];
	for (const [component, list] of byComp) {
		const seenProps = new Set<string>();
		const slots: ComponentSlot[] = [];
		for (const b of list) {
			if (seenProps.has(b.prop)) continue;
			seenProps.add(b.prop);
			slots.push({ selector: b.selector, kind: inferSlotKind(b.selector, b.prop), source: b.prop });
		}
		if (slots.length) {
			out.push({ component, containerSelector: component.includes('/pages/') ? 'main' : `[data-part="${cardName(component)}"]`, slots });
		}
	}
	return out;
}

function deriveHomeAndSettingsSlotMaps(target: string, bindings: readonly BindingLike[]): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	const pageComp = bindings.find((b) => b.component.endsWith(`/${target}.svelte`))?.component;
	if (target === 'HubHomePage' && pageComp) {
		out.push({
			component: pageComp,
			containerSelector: 'main',
			slots: [
				{ selector: 'a#pg-open-inbox', kind: 'button', label: 'Open inbox (/needs-you)', source: 'fixed:Open inbox' },
				{ selector: 'a#pg-view-blocked', kind: 'button', label: 'View blocked (/tasks?status=blocked)', source: 'fixed:View blocked' },
				{ selector: 'a#pg-view-tasks', kind: 'button', label: 'View tasks (/tasks)', source: 'fixed:View tasks' },
				{ selector: 'a#pg-view-agents', kind: 'button', label: 'View agents (/agents)', source: 'fixed:View agents' },
				{
					selector: '.status-line .status-computers',
					kind: 'meta',
					label: 'Separate item with · separator (e.g. 1 linked computer: Mac)',
					source: 'computers[0].name',
					emptyText: 'No linked computers'
				},
				{
					selector: '.status-line .status-quota',
					kind: 'meta',
					label: 'Provider + % left (e.g. Claude: 71% left; never raw id)',
					source: 'quota[0].provider + quota[0].limits[0].remainingPercent',
					formatter: 'capitalizeProviderPercentLeft',
					emptyText: 'No quota data'
				}
			]
		});
	}
	if (target === 'HubTaskDetailPage' && pageComp) {
		out.push({
			component: pageComp,
			containerSelector: 'main',
			slots: [
				{ selector: 'main h1', kind: 'title', label: 'Task title via PageHeading only (never currentWork)', source: 'title', emptyText: 'Task not found' },
				{ selector: 'main .ny-project-identity .ny-eyebrow', kind: 'label', label: 'Project eyebrow above h1', source: 'project' },
				{ selector: 'main .ny-glyph', kind: 'preview', droppedReason: 'Omit 42px decorative glyph on TaskDetail; use clean text header with project eyebrow and status pill' },
				{ selector: 'main .ny-status', kind: 'badge', label: 'Status pill beside heading (stacked at 390px)', source: 'status', formatter: 'capitalize' },
				{ selector: 'main .ny-task-facts div strong', kind: 'meta', label: 'Agent (2-letter initials avatar + full name)', source: 'agent' },
				{ selector: 'main .ny-task-start strong', kind: 'date', label: 'Started', source: 'startedAt', formatter: 'timeLabel' },
				{ selector: 'main .ny-current-work h2', kind: 'body', label: 'Current work in card only (never h1 title)', source: 'currentWork' },
				{ selector: 'main .ny-latest-note p', kind: 'body', label: 'Latest note (with "Latest note" label above)', source: 'latestNote' },
				{ selector: 'a#pg-tasks', kind: 'button', label: 'Back link to /tasks', source: 'fixed:Tasks' },
				{ selector: 'button#pg-open-chat', kind: 'button', label: 'Open chat (gold token pair)', source: 'fixed:Open chat' }
			]
		});
	}
	if (target === 'HubSettingsPage' && pageComp) {
		out.push({
			component: pageComp,
			containerSelector: 'section.card (max-width:960px; left-aligned in HubPagesShell content slot, no own margin:auto or horizontal padding)',
			slots: [
				{ selector: '.row-account .row-value', kind: 'body', label: 'Account', source: 'session.actor.name' },
				{ selector: 'button#pg-sign-out', kind: 'button', label: 'Sign out', source: 'fixed:Sign out' },
				{
					selector: '.row-devices .row-value',
					kind: 'date',
					label: 'Devices: separate name/time columns (1 empty line)',
					source: 'devices[0].lastSeenAt',
					formatter: 'timeLabel',
					emptyText: 'No linked devices yet.'
				},
				{
					selector: '.row-computers .row-value',
					kind: 'meta',
					label: 'Computers: separate name/status columns (explicit map; 1 empty)',
					source: 'computers[0].name',
					formatter: 'explicitStatusMap',
					emptyText: 'No linked computers yet.'
				},
				{
					selector: '.row-usage .row-value',
					kind: 'meta',
					label: 'Usage: Provider + % left (never subscription-1; 1 empty line)',
					source: 'quota[0].provider + quota[0].limits[0].remainingPercent',
					formatter: 'capitalizeProviderPercentLeft',
					emptyText: 'No usage data yet.'
				},
				{
					selector: '.row-projects .row-value',
					kind: 'date',
					label: 'Projects (one empty sentence only)',
					source: 'projects[0].createdAt',
					formatter: 'timeLabel',
					emptyText: 'No projects yet.'
				}
			]
		});
	}
	return out;
}

function deriveNeedsYouAnswerSlotMaps(target: string, bindings: readonly BindingLike[]): ComponentSlotMap[] {
	if (!/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(target)) return [];
	const out: ComponentSlotMap[] = [];
	const pageComp = bindings.find((b) => b.component.includes('/pages/'))?.component;
	const formComp = bindings.find((b) => b.component.endsWith('/AskAnswerForm.svelte'))?.component;
	if (pageComp) {
		out.push({
			component: pageComp,
			containerSelector: 'main',
			slots: [
				{
					selector: 'h1#ny-title',
					kind: 'title',
					label: 'PageHeading title',
					source: 'ask.title',
					emptyText: 'Question not found'
				}
			]
		});
	}
	if (formComp) {
		out.push({
			component: formComp,
			containerSelector: '[data-part="AskAnswerForm"]',
			slots: [
				{ selector: 'p.ask-question', kind: 'body', label: 'Question', source: 'question' },
				{
					selector: 'ul.ask-options',
					kind: 'body',
					label: 'Options (option.label, option.effect, option.recommended badge)',
					source: 'options'
				},
				{
					selector: '#ny-confirm',
					kind: 'body',
					label: 'Confirm text per category (deploy/money/secret, confirming phase only)',
					source: 'confirm'
				}
			]
		});
	}
	return out;
}

export function deriveComponentSlotMaps(
	target: string,
	design: readonly DesignView[],
	bindings: readonly BindingLike[]
): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	const covered = new Set<string>();
	for (const m of deriveNeedsYouAnswerSlotMaps(target, bindings)) {
		covered.add(m.component);
		out.push(m);
	}
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html;
	if (html) {
		const card = extractFirstCardHtml(html);
		if (card) {
			const rawSlots = extractCardRawSlots(card.markup);
			if (rawSlots.length) {
				const cardComponents = [...new Set(bindings.map((b) => b.component).filter((c) => CARD_MAPPERS[cardName(c)]))];
				const hasVariants = VARIANT_CLASS_RE.test(card.markup);
				for (const component of cardComponents) {
					const name = cardName(component);
					const spec = CARD_MAPPERS[name];
					covered.add(component);
					const slots = rawSlots.map(spec.map);
					if (name === 'TaskCard' && /\bny-glyph\b/.test(card.markup)) {
						slots.push({
							selector: '.ny-glyph',
							kind: 'preview',
							droppedReason:
								'TaskSummary has no kind field; use one consistent task glyph rather than varying by a nonexistent task.kind'
						});
					}
					out.push({
						component,
						containerSelector: card.containerSelector,
						slots,
						...(hasVariants ? { tileVariantField: spec.variantField } : {})
					});
				}
			}
		}
	}
	const crumbMap = deriveExplorerBreadcrumbSlotMap(target, bindings);
	if (crumbMap) out.push(crumbMap);
	const pageSlotMaps = deriveHomeAndSettingsSlotMaps(target, bindings);
	for (const m of pageSlotMaps) {
		covered.add(m.component);
		out.push(m);
	}
	if (/^HubPageStateFrame$/i.test(target)) {
		const comp =
			bindings.find((b) => /HubPageStateFrame\.svelte$/i.test(b.component))?.component ??
			'packages/reports/src/built/components/HubPageStateFrame.svelte';
		covered.add(comp);
		out.push({
			component: comp,
			containerSelector: 'main',
			slots: [
				{ selector: 'main h1', kind: 'title', label: 'Dark #0d1a26 heading ONLY when !hasData (with data render children only)', source: 'title' },
				{ selector: 'section.card', kind: 'meta', label: 'One card when !hasData; offline+hasData = children + thin line, no card', source: 'status' },
				{ selector: 'section.card p', kind: 'body', label: 'Plain-word error/offline text (no status codes or URLs)', source: 'errorMessage', optional: true },
				{ selector: 'button.btn-retry', kind: 'button', label: 'Try again / Trying... (1 call even on double click)', source: 'fixed:Try again' }
			]
		});
	}
	if (/^ChiefOfStaffWidget$/i.test(target) && bindings.some((b) => b.prop === 'computers')) {
		const comp =
			bindings.find((b) => /ChiefOfStaffWidget\.svelte$/i.test(b.component))?.component ??
			'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
		covered.add(comp);
		out.push({
			component: comp,
			containerSelector: 'section.cos-widget, aside.cos-widget, div.cos-widget',
			tileVariantField: 'computers[0].online',
			slots: [
				{ selector: 'header.cos-widget-header .cos-actor', kind: 'label', droppedReason: 'Do not show signed-in person in header as computer owner' },
				{ selector: 'span.cos-widget-status', kind: 'meta', label: 'Computer · linked/offline; .cos-status-dot green ONLY when online', source: 'computers[0].name · computers[0].online', emptyText: 'No computer linked' },
				{ selector: 'div.cos-messages .cos-date-divider', kind: 'date', label: 'Day divider ("Today", "Dec 13"), never time', source: 'messages[0].time', formatter: 'dayLabel' },
				{ selector: 'textarea.cos-composer-input', kind: 'body', source: 'draft', emptyText: 'Message Chief of Staff', optional: true },
				{ selector: 'button.cos-send-btn', kind: 'button', source: 'fixed:Send' }
			]
		});
	}
	const projectDetailComp = bindings.find((b) => b.component.endsWith('/HubProjectDetailPage.svelte'))?.component;
	if (projectDetailComp && !covered.has(projectDetailComp)) {
		covered.add(projectDetailComp);
		out.push({
			component: projectDetailComp,
			containerSelector: 'section.hx-detail-card',
			slots: [
				{ selector: 'dl .hx-detail-row:nth-of-type(1) dd', kind: 'meta', label: 'Repository', source: 'project.sourceRepository', emptyText: 'Not linked' },
				{ selector: 'dl .hx-detail-row:nth-of-type(2) dd', kind: 'meta', label: 'Commit', source: 'project.collaborationCommit', emptyText: 'No commit yet' },
				{ selector: 'dl .hx-detail-row:nth-of-type(3) dd', kind: 'meta', label: 'Owner', source: 'project.ownerId' },
				{ selector: 'dl .hx-detail-row:nth-of-type(4) dd', kind: 'badge', label: 'Role', source: 'project.role', formatter: 'capitalize' },
				{ selector: 'dl .hx-detail-row:nth-of-type(5) dd', kind: 'date', label: 'Created', source: 'project.createdAt', formatter: 'timeLabel' }
			]
		});
	}
	const reminderComp = bindings.find((b) => b.component.endsWith('/ReminderCard.svelte'))?.component;
	if (reminderComp && !covered.has(reminderComp)) {
		covered.add(reminderComp);
		out.push({
			component: reminderComp,
			containerSelector: 'div.reminder-row',
			slots: [
				{ selector: '.reminder-title', kind: 'title', source: 'reminder.title' },
				{ selector: 'span.due-date', kind: 'date', label: 'Due', source: 'reminder.dueAt', formatter: 'timeLabel' },
				{ selector: 'span.pill', kind: 'badge', source: 'reminder.receiptState', formatter: 'explicitStatusMap' }
			]
		});
	}
	if (!out.length) {
		out.push(...deriveGenericBindingSlotMaps(bindings, covered));
	}
	return out;
}

const DATE_LABEL_RULES: ReadonlyArray<{ labelRe: RegExp; fieldRe: RegExp }> = [
	{ labelRe: /^(?:last\s+)?(?:updated|modified)$/i, fieldRe: /(?:updated|modified)At$/i },
	{ labelRe: /^(?:created|added)$/i, fieldRe: /(?:created|added)At$/i },
	{ labelRe: /^(?:due|next\s+run|scheduled)$/i, fieldRe: /(?:due|nextRun|scheduled)At$/i },
	{ labelRe: /^(?:last\s+run|last\s+ran)$/i, fieldRe: /(?:lastRun|ran)At$/i },
	{ labelRe: /^(?:requested|asked)$/i, fieldRe: /(?:requested|asked|created)At$/i },
	{ labelRe: /^(?:synced|last\s+sync)$/i, fieldRe: /syncedAt$/i }
];

function dateSlotLabel(slot: ComponentSlot): string | undefined {
	if (slot.label) return slot.label.trim();
	return /data-label\s*=\s*["']([^"']+)["']/i.exec(slot.selector)?.[1]?.trim();
}

function dateLabelMismatchIssue(component: string, slot: ComponentSlot): string | null {
	if (slot.kind !== 'date' || !slot.source || slot.source.startsWith('fixed:')) return null;
	const label = dateSlotLabel(slot);
	if (!label) return null;
	const rule = DATE_LABEL_RULES.find((r) => r.labelRe.test(label));
	if (!rule) return null;
	const field = slot.source.split('.').pop()?.trim() ?? slot.source;
	if (rule.fieldRe.test(field)) return null;
	return `Slot ${slot.selector} on ${component} labels date as "${label}" but binds "${slot.source}"; relabel the slot to match the field or bind a matching date field`;
}

type StateFixtureLike = {
	name: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
};

function resolvePathInRecord(record: Record<string, unknown>, expr: string): { found: boolean; value: unknown } {
	const tokens = expr.match(/[^.[\]]+/g);
	if (!tokens?.length) return { found: false, value: undefined };
	if (!(tokens[0] in record)) return { found: false, value: undefined };
	let cur: unknown = record[tokens[0]];
	for (let i = 1; i < tokens.length; i++) {
		if (cur === null || cur === undefined || typeof cur !== 'object') return { found: false, value: undefined };
		const key = tokens[i];
		if (Array.isArray(cur)) {
			const idx = Number(key);
			if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return { found: false, value: undefined };
			cur = cur[idx];
		} else {
			if (!(key in (cur as Record<string, unknown>))) return { found: false, value: undefined };
			cur = (cur as Record<string, unknown>)[key];
		}
	}
	return { found: true, value: cur };
}

function isNonEmptyFixtureValue(v: unknown): boolean {
	if (v === null || v === undefined) return false;
	if (typeof v === 'string') return v.trim().length > 0;
	if (Array.isArray(v)) return v.length > 0;
	return true;
}

function resolveSlotTokenInFixtures(
	component: string,
	token: string,
	fixtureProps: Record<string, Record<string, unknown>>
): { found: boolean; value: unknown } {
	const own = fixtureProps[component];
	if (own) {
		const hit = resolvePathInRecord(own, token);
		if (hit.found) return hit;
	}
	for (const rec of Object.values(fixtureProps)) {
		if (!rec || typeof rec !== 'object') continue;
		const hit = resolvePathInRecord(rec, token);
		if (hit.found) return hit;
	}
	return { found: false, value: undefined };
}

const PREVIEW_URL_RE = /\/part-previews\/([A-Za-z0-9._-]+\.(?:webp|png|jpe?g))/g;
const IMAGE_FIELD_KEYS = new Set(['url', 'src', 'thumbUrl', 'fullUrl', 'image']);

function collectImageRefs(node: unknown, out: Array<{ key: string; url: string }>): void {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const item of node) collectImageRefs(item, out);
		return;
	}
	for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
		if (IMAGE_FIELD_KEYS.has(key) && typeof val === 'string' && val.trim()) {
			out.push({ key, url: val.trim() });
		} else {
			collectImageRefs(val, out);
		}
	}
}

export function missingPreviewAssetIssues(
	states: readonly StateFixtureLike[] | undefined,
	root = process.cwd()
): string[] {
	if (!states?.length) return [];
	const staticRoot = join(root, 'packages', 'hub', 'static');
	const staticDir = join(staticRoot, 'part-previews');
	if (!existsSync(staticDir)) return [];
	const missing = new Set<string>();
	const text = JSON.stringify(states);
	for (const m of text.matchAll(PREVIEW_URL_RE)) {
		const file = m[1];
		if (!existsSync(join(staticDir, file))) {
			missing.add(`/part-previews/${file}`);
		}
	}
	const refs: Array<{ key: string; url: string }> = [];
	for (const st of states) {
		if (st.notApplicable) continue;
		collectImageRefs(st.fixtureProps, refs);
	}
	for (const { url } of refs) {
		if (/^data:image\//i.test(url)) continue;
		const rel = url.replace(/^\/+/, '');
		if (!url.startsWith('/') || !existsSync(join(staticRoot, rel))) {
			missing.add(url);
		}
	}
	return [...missing].sort().map(
		(url) => `Fixture references missing image asset "${url}" not found in packages/hub/static (use fixed /part-previews/sample-*.webp fixtures)`
	);
}

export function slotMapIssues(
	slotMaps: readonly ComponentSlotMap[],
	design: readonly DesignView[],
	states?: readonly StateFixtureLike[],
	root = process.cwd()
): string[] {
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html ?? '';
	const hasVariants = VARIANT_CLASS_RE.test(html);
	const populatedProps = states?.find((s) => s.name === 'populated' && !s.notApplicable)?.fixtureProps;
	const issues: string[] = [...missingPreviewAssetIssues(states, root)];
	for (const map of slotMaps) {
		const usedFields = new Set<string>();
		for (const slot of map.slots) {
			if (!slot.source && !slot.droppedReason) {
				issues.push(`Slot ${slot.selector} (${slot.kind}) on ${map.component} must map to a field/fixed text or provide droppedReason`);
			}
			const dateIssue = dateLabelMismatchIssue(map.component, slot);
			if (dateIssue) issues.push(dateIssue);
			if (slot.source && !slot.source.startsWith('fixed:')) {
				for (const field of slot.source.split(/[,·+]/).map((f) => f.trim()).filter(Boolean)) {
					if (usedFields.has(field)) {
						issues.push(`Slot map for ${map.component} maps field "${field}" more than once; each field may appear at most once per card`);
					}
					usedFields.add(field);
					if (populatedProps && !slot.droppedReason && !slot.optional) {
						const resolved = resolveSlotTokenInFixtures(map.component, field, populatedProps);
						if (!resolved.found || !isNonEmptyFixtureValue(resolved.value)) {
							issues.push(
								`Slot ${slot.selector} on ${map.component} maps "${field}" which is missing or empty in populated fixtureProps (fix source field or mark optional: true)`
							);
						}
					}
				}
			}
		}
		if (hasVariants && !map.tileVariantField) {
			issues.push(`Slot map for ${map.component} must map tileVariantField because the design uses tile variant classes`);
		}
	}
	const hasPreviewSlot = slotMaps.some((m) =>
		m.slots.some((s) => s.kind === 'preview' && !s.droppedReason && (!s.source || !s.source.startsWith('fixed:')))
	);
	if (hasPreviewSlot && populatedProps) {
		const popRefs: Array<{ key: string; url: string }> = [];
		collectImageRefs(populatedProps, popRefs);
		const staticRoot = join(root, 'packages', 'hub', 'static');
		const hasRealImage = popRefs.some(({ url }) =>
			/^data:image\//i.test(url) || (url.startsWith('/') && existsSync(join(staticRoot, url.replace(/^\/+/, ''))))
		);
		if (!hasRealImage) {
			issues.push(
				'Populated fixtureProps must include at least one existing preview image (e.g. /part-previews/sample-page-thumb.webp) when the plan has a preview slot'
			);
		}
	}
	if (states?.length) {
		for (const st of states) {
			if (st.notApplicable || !st.fixtureProps) continue;
			for (const [comp, props] of Object.entries(st.fixtureProps)) {
				if (!props || typeof props !== 'object') continue;
				const opts = (props as Record<string, unknown>).options;
				if (!Array.isArray(opts) || opts.length === 0) continue;
				opts.forEach((entry, idx) => {
					const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
					const hasLabel =
						obj &&
						((typeof obj.label === 'string' && obj.label.trim().length > 0) ||
							(typeof obj.text === 'string' && obj.text.trim().length > 0));
					if (!hasLabel) {
						issues.push(
							`State "${st.name}" component "${comp}" prop "options"[${idx}] must have a non-empty string "label" (found unlabelled or nested record)`
						);
					}
				});
			}
		}
	}
	return [...new Set(issues)];
}

export function slotMapPromptSection(slotMaps: readonly ComponentSlotMap[] | undefined): string {
	if (!slotMaps?.length) return '';
	const lines = [
		'Component slot map (exact field-to-slot truth shared by builder and eye-review judge; each field at most once per card; flexible text children MUST set min-width: 0 and overflow-wrap: anywhere, meta lines MUST set flex-wrap: wrap, combine meta pairs using the Svelte expression {" · "} (so visible text is always "A · B", never trimmed to "A· B"), keep at least 12px vertical gap between the meta line and the card title (at 390px too), and nothing may overflow past a card\'s inner edge at 390px phone width; for ALL status badges/dots use an explicit map per known value—green ONLY for approved/done/ready/active/running, red for denied/failed/blocked/error, amber for pending/waiting/queued, neutral grey for expired/idle/paused/cancelled and EVERY unknown value, always rendering the real status text, NEVER a two-way ternary):'
	];
	for (const map of slotMaps) {
		const variant = map.tileVariantField ? ` | tile variant by: ${map.tileVariantField}` : '';
		lines.push(`- ${map.component} (${map.containerSelector}${variant}):`);
		for (const s of map.slots) {
			if (s.droppedReason) {
				lines.push(`  * ${s.selector} [${s.kind}]: OMIT (${s.droppedReason})`);
			} else {
				const fmt = s.formatter ? ` format=${s.formatter}` : '';
				const emp = s.emptyText ? ` empty="${s.emptyText}"` : s.kind === 'chip' ? ' empty=omit' : '';
				lines.push(`  * ${s.selector} [${s.kind}] -> ${s.source}${fmt}${emp}`);
			}
		}
	}
	return lines.join('\n');
}
