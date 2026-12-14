import type { ComponentSlot, RawSlot } from './uiWiringSlotMap.types';

export const VARIANT_CLASS_RE = /\b(?:ny-tile|ny-badge|role-pill|card|tile)--[a-z0-9-]+\b/i;

export function cardName(component: string): string {
	return component.split('/').pop()?.replace(/\.svelte$/, '') ?? component;
}

export function extractFirstCardHtml(html: string): { containerSelector: string; markup: string } | null {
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
			return { containerSelector: `${tag}.${primaryClass}`, markup: body.slice(open.index, m.index + m[0].length) };
		}
	}
	return null;
}

function collectDtDdSlots(inner: string, seen: Set<string>, out: RawSlot[]): void {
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
}

function slotSelectorForTag(tag: string, cls: string): string {
	const firstCls = cls.split(/\s+/).filter(Boolean)[0];
	if (firstCls) return `${tag}.${firstCls}`;
	return tag === 'span' ? '.ny-card-meta > span:last-child' : tag;
}

export function extractCardRawSlots(cardHtml: string): RawSlot[] {
	const out: RawSlot[] = [];
	const inner = cardHtml
		.replace(/^<[^>]+>/, '')
		.replace(/<\/[^>]+>$/, '')
		.replace(/<span\b[^>]*\b(?:ny-agent-dot|dot)\b[^>]*>\s*<\/span>/gi, '');
	const seen = new Set<string>();
	collectDtDdSlots(inner, seen, out);
	const elRe = /<(h2|h3|p|span|button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
	for (let m = elRe.exec(inner); m; m = elRe.exec(inner)) {
		const tag = m[1].toLowerCase();
		const cls = /\bclass\s*=\s*["']([^"']+)["']/i.exec(m[2] ?? '')?.[1] ?? '';
		if (/\b(?:ny-glyph|ny-agent-dot|ny-chief-short|ny-chief-full)\b/.test(cls)) continue;
		const text = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		if (!text || (tag === 'span' && /\bmeta-commit\b/.test(cls))) continue;
		const sel = slotSelectorForTag(tag, cls);
		if (seen.has(sel)) continue;
		seen.add(sel);
		out.push({ selector: sel, tag, cls, text });
	}
	return out;
}

function mapAgentSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'title', source: 'agent.currentTask', emptyText: 'No current task' };
	if (/\bny-project\b/.test(raw.cls)) return { selector: raw.selector, kind: 'label', source: 'agent.name' };
	if (/\bny-kind\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'meta', label: 'Space both sides of dot (Active · Primary Mac); 1-col centred at <=768px', source: 'agent.state · agent.machine', formatter: 'capitalize' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls))
		return { selector: 'button[data-action="openChat"]', kind: 'button', source: 'fixed:Open chat' };
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

function mapVaultSlot(raw: RawSlot): ComponentSlot {
	if (/\bny-agent\b/.test(raw.cls)) return { selector: raw.selector, kind: 'label', source: 'request.agent' };
	if (/\bny-badge\b/.test(raw.cls)) return { selector: raw.selector, kind: 'badge', source: 'request.status', formatter: 'capitalize' };
	if (raw.tag === 'h2' || /\bny-card-title\b/.test(raw.cls)) return { selector: raw.selector, kind: 'title', source: 'request.taskLabel' };
	if (/\bny-card-scope\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'body', droppedReason: 'VaultRequestSummary has no description field; scope is shown in .ny-scope-chip' };
	if (/\bny-scope-chip\b/.test(raw.cls)) return { selector: raw.selector, kind: 'chip', source: 'request.safeOutcome', optional: true };
	if (raw.tag === 'span' && raw.selector.includes('last-child'))
		return { selector: raw.selector, kind: 'date', source: 'request.requestedAt', formatter: 'timeLabel' };
	if (raw.tag === 'button')
		return { selector: raw.selector, kind: 'button', droppedReason: 'Approval happens on your phone; omit Review button' };
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapScheduledSlot(raw: RawSlot): ComponentSlot {
	if (/\bny-project\b/.test(raw.cls)) return { selector: raw.selector, kind: 'label', source: 'run.source', formatter: 'capitalize' };
	if (/\bny-kind\b/.test(raw.cls)) return { selector: raw.selector, kind: 'date', source: 'run.dueAt', formatter: 'timeLabel' };
	if (raw.tag === 'h2' || /\bny-q\b/.test(raw.cls)) return { selector: raw.selector, kind: 'title', source: 'run.title' };
	if (/\bny-recurrence\b/.test(raw.cls)) return { selector: raw.selector, kind: 'body', source: 'run.recurrence', emptyText: 'One-time run' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls))
		return { selector: 'button[data-action="openChat"]', kind: 'button', source: 'fixed:Open chat' };
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapProjectDdSlot(raw: RawSlot): ComponentSlot | null {
	if (/^lead$/i.test(raw.text)) return { selector: raw.selector, kind: 'meta', droppedReason: 'ProjectSummary has no lead field' };
	if (/^repository$/i.test(raw.text)) return { selector: raw.selector, kind: 'meta', source: 'project.sourceRepository', emptyText: 'Not linked' };
	if (/^(?:updated|created)$/i.test(raw.text)) return { selector: raw.selector, kind: 'date', label: raw.text, source: 'project.createdAt', formatter: 'timeLabel' };
	if (/^commit$/i.test(raw.text)) return { selector: raw.selector, kind: 'meta', source: 'project.collaborationCommit', emptyText: 'No commit yet' };
	return null;
}

function mapProjectSlot(raw: RawSlot): ComponentSlot {
	if (/\bpreview-caption\b/.test(raw.cls))
		return { selector: raw.selector, kind: 'preview', label: 'First accepted page thumb from ListProjects; null -> quiet project initials', source: 'project.preview.thumbUrl', emptyText: 'Project initials', optional: true };
	if (raw.tag === 'h2' || /\bcard-title\b/.test(raw.cls)) return { selector: raw.selector, kind: 'title', source: 'project.name' };
	if (/\brole-pill\b/.test(raw.cls)) return { selector: raw.selector, kind: 'badge', source: 'project.role', formatter: 'capitalize' };
	if (raw.tag === 'dd') {
		const dd = mapProjectDdSlot(raw);
		if (dd) return dd;
	}
	if (raw.tag === 'a' || raw.tag === 'button' || /\bopen-project\b/.test(raw.cls))
		return { selector: raw.selector.replace(/^button(?=[.#\[]|$)/i, 'a'), kind: 'button', label: 'Navigation link (<a>, never <button>)', source: 'fixed:Open project' };
	return { selector: raw.selector, kind: 'meta', droppedReason: `Unbound slot "${raw.text}"` };
}

function mapTaskSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls)) return { selector: raw.selector, kind: 'title', source: 'task.title' };
	if (/\bny-project\b/.test(raw.cls)) return { selector: raw.selector, kind: 'label', source: 'task.project', emptyText: 'Workspace' };
	if (/\bny-kind\b/.test(raw.cls)) return { selector: raw.selector, kind: 'meta', source: 'task.status', formatter: 'explicitStatusMap' };
	if (raw.tag === 'button' || raw.tag === 'a' || /\bny-review\b/.test(raw.cls))
		return { selector: raw.selector.replace(/^button(?=[.#\[]|$)/i, 'a'), kind: 'button', label: 'Navigation link (<a>, never <button>)', source: 'fixed:Open task' };
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

function mapPlanSlot(raw: RawSlot): ComponentSlot {
	if (raw.tag === 'h2' || raw.tag === 'h3' || /\bny-q\b/.test(raw.cls)) return { selector: raw.selector, kind: 'title', source: 'plan.title' };
	if (/\bny-project\b/.test(raw.cls)) return { selector: raw.selector, kind: 'label', source: 'plan.project', emptyText: 'Workspace' };
	if (/\bny-kind\b|\bny-state\b/.test(raw.cls)) return { selector: raw.selector, kind: 'meta', source: 'plan.state', formatter: 'explicitStatusMap' };
	if (raw.tag === 'span' && /\d+\/\d+/.test(raw.text)) return { selector: raw.selector, kind: 'meta', source: 'plan.stepsDone' };
	if (raw.tag === 'button' || /\bny-review\b/.test(raw.cls)) return { selector: raw.selector, kind: 'button', source: 'fixed:Open steps' };
	return { selector: raw.selector, kind: 'body', droppedReason: `Unbound decorative slot "${raw.text}"` };
}

export const CARD_MAPPERS: Record<string, { map: (raw: RawSlot) => ComponentSlot; variantField: string }> = {
	AgentCard: { map: mapAgentSlot, variantField: 'agent.state' },
	VaultRequestCard: { map: mapVaultSlot, variantField: 'request.status' },
	ScheduledCard: { map: mapScheduledSlot, variantField: 'run.source' },
	ProjectCard: { map: mapProjectSlot, variantField: 'project.role' },
	TaskCard: { map: mapTaskSlot, variantField: 'task.status' },
	PlanCard: { map: mapPlanSlot, variantField: 'plan.state' }
};

export function inferSlotKind(selector: string, prop: string): ComponentSlot['kind'] {
	if (/\bh1\b|\bh2\b|title/i.test(selector) || /title$/i.test(prop)) return 'title';
	if (/At$|Date$|time/i.test(prop)) return 'date';
	if (/badge|pill|status|role|state/i.test(selector + ' ' + prop)) return 'badge';
	if (/img|preview|screenshot/i.test(selector + ' ' + prop)) return 'preview';
	if (/button|btn/i.test(selector)) return 'button';
	if (/body|question|text|note|message|draft|confirm/i.test(prop)) return 'body';
	return 'meta';
}
