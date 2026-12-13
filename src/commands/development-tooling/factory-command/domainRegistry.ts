// @harness-uid u_kw7hf3onif
// Canonical domain registry for the UI wiring planner: legacy page factories
// (HubTasksPageFactory and friends) are rewritten to the ONE backend factory
// per domain declared in domainFactoryInputs, backed by existing APIs.
// Sample-label steps invented from artboard text never become canonical
// steps; they stay flagged fail-closed until the planner re-plans them.
// Retirement below is a pure dry run: it lists blockers and consumers and
// never deletes anything, until canonical contracts are built and adopted.
import { domainFactoryInput, domainFactoryInputs } from './domainFactoryInputs';
import type {
	CanonicalStepRef,
	DomainBindingRow,
	LegacyFactoryPlan,
	RetirementInput
} from './domainRegistry.types';

export type { CanonicalStepRef, DomainBindingRow, LegacyFactoryPlan, RetirementInput };

const canonicalFactories = new Set(domainFactoryInputs.map((d) => d.factory));
const PAGE_SHAPED_FACTORY_RE =
	/^(?:Hub.*Page|Project(?:Parts|Pages|PageDetail|Components|ComponentDetail|Factories|FactoryDetail|Detail)|TaskDetail)Factory$/;

/** True for page-shaped Hub or Explorer factories forbidden by one-factory = one-operation. */
export function isPageShapedFactory(factory: string): boolean {
	return PAGE_SHAPED_FACTORY_RE.test(factory);
}

/** Domains a legacy factory was superseded by, sorted; splits list every domain. */
export function legacyFactoryDomains(factory: string): string[] {
	const domains = new Set<string>();
	for (const input of domainFactoryInputs) {
		if (input.factory === factory) domains.add(input.domain);
		for (const entry of input.supersedes)
			if ((entry.split(' ')[0] ?? '') === factory) domains.add(input.domain);
	}
	return [...domains].sort();
}

/** Every superseded factory name that is not itself a canonical factory name. */
export function legacyFactories(): string[] {
	const names = new Set<string>();
	for (const input of domainFactoryInputs)
		for (const entry of input.supersedes) {
			const legacy = entry.split(' ')[0] ?? '';
			if (legacy && !canonicalFactories.has(legacy)) names.add(legacy);
		}
	return [...names].sort();
}

const targetDomains: Record<string, string> = {
	tasks: 'Tasks',
	taskdetail: 'Tasks',
	reminders: 'Reminders',
	agents: 'Agents',
	projects: 'Projects',
	projectdetail: 'Projects',
	plans: 'Plans',
	scheduled: 'Scheduled',
	vault: 'Vault',
	settings: 'Settings'
};

/** Canonical domain for a page/component target; Home counts and shell pass through. */
export function domainForTarget(target: string): string | undefined {
	const stem = (target.split('/').pop() ?? target)
		.replace(/\.svelte$/, '')
		.replace(/^Hub/, '')
		.replace(/Page$/, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
	if (stem.startsWith('needsyou')) return 'NeedsYou';
	return targetDomains[stem];
}

function isPassthroughTarget(target: string): boolean {
	const stem = (target.split('/').pop() ?? target).replace(/\.svelte$/, '').toLowerCase();
	return stem.includes('needsyou') || /^(hub)?home(page)?$/.test(stem) || stem.includes('shell');
}

/** Legacy factory/step -> canonical step, from the inventoried factory.json steps. */
const legacyStepMap: Record<string, CanonicalStepRef> = {
	'HubTasksPageFactory/load-tasks': { factory: 'TasksFactory', step: 'read-tasks', apiRequest: 'GET /api/hub-home' },
	'TaskDetailFactory/read-card': { factory: 'TasksFactory', step: 'read-task-detail', apiRequest: 'local only' },
	'TaskDetailFactory/open-chat': { factory: 'TasksFactory', step: 'open-task-chat', port: 'chat', apiRequest: 'POST /api/hub-home/chat' },
	'HubProjectsPageFactory/load-projects': { factory: 'ProjectsFactory', step: 'list-projects', port: 'projects', apiRequest: 'GET /api/projects' },
	'ProjectDetailFactory/select-project': { factory: 'ProjectsFactory', step: 'read-project', apiRequest: 'GET /api/projects/:projectId' },
	'ProjectDetailFactory/read-apps': { factory: 'ExplorerFactory', step: 'read-parts-list', apiRequest: 'GET /api/projects/:projectId/parts/:kind' },
	'PlansFactory/load-plans': { factory: 'PlansFactory', step: 'read-plans', apiRequest: 'GET /api/hub-home' },
	'PlansFactory/load-count4': { factory: 'PlansFactory', step: 'count-plan-steps', port: 'count', apiRequest: 'local only' },
	'AgentsFactory/load-agents': { factory: 'AgentsFactory', step: 'read-agents', apiRequest: 'GET /api/hub-home' },
	'AgentsFactory/handle-open-chat': { factory: 'AgentsFactory', step: 'open-agent-chat', apiRequest: 'POST /api/hub-home/chat' },
	'AgentsFactory/open-chat': { factory: 'AgentsFactory', step: 'open-agent-chat', apiRequest: 'POST /api/hub-home/chat' },
	'HubScheduledPageFactory/load-scheduled': { factory: 'ScheduledFactory', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/hub-home' },
	'HubScheduledPageFactory/load-count4': { factory: 'ScheduledFactory', step: 'count-runs', port: 'count', apiRequest: 'local only' },
	'HubScheduledPageFactory/handle-all': { factory: 'ScheduledFactory', step: 'filter-schedule', apiRequest: 'local only' },
	'HubScheduledPageFactory/handle-tracker': { factory: 'ScheduledFactory', step: 'filter-schedule', apiRequest: 'local only' },
	'HubScheduledPageFactory/handle-claude': { factory: 'ScheduledFactory', step: 'filter-schedule', apiRequest: 'local only' },
	'HubScheduledPageFactory/handle-open-chat': { factory: 'ScheduledFactory', step: 'open-run-chat', apiRequest: 'POST /api/hub-home/chat' },
	'HubScheduledPageFactory/open-chat': { factory: 'ScheduledFactory', step: 'open-run-chat', apiRequest: 'POST /api/hub-home/chat' },
	'VaultRequestsFactory/read-summaries': { factory: 'VaultFactory', step: 'read-requests', apiRequest: 'GET /api/tracker-overview' },
	'VaultRequestsFactory/filter-requests': { factory: 'VaultFactory', step: 'filter-requests', apiRequest: 'local only' },
	'VaultRequestsFactory/open-native': { factory: 'VaultFactory', step: 'open-native-request', apiRequest: 'local only' },
	'HubRemindersPageFactory/handle-new-reminder': { factory: 'RemindersFactory', step: 'open-create', apiRequest: 'local only' },
	'HubpersonalFactory/load-hub-personal': { factory: 'SettingsFactory', step: 'set-scope', apiRequest: 'POST /api/hub-personal' }
};

const sampleLabelSteps = new Set([
	'load-check-tablet-layout',
	'load-set-reminder-time',
	'load-restore-workspace',
	'load-test-new-palette',
	'load-review-release-notes',
	'load-share-palette-draft',
	'load-review-work',
	'load-afternoon-check',
	'load-weekly-notes',
	'load-count4'
]);
const sampleStepFactories = (factory: string) =>
	/^Hub.*PageFactory$/.test(factory) || factory === 'AgentsFactory' || factory === 'PlansFactory';

/** True for steps named from artboard sample text or numbered sample rows. */
export function isSampleLabelStep(factory: string, step: string): boolean {
	if (!sampleStepFactories(factory)) return false;
	if (sampleLabelSteps.has(step)) return true;
	return /\d+$/.test(step);
}

function canonicalForRow(row: DomainBindingRow): CanonicalStepRef | undefined {
	const mapped = legacyStepMap[`${row.factory}/${row.step}`];
	if (mapped) return mapped;
	for (const domain of legacyFactoryDomains(row.factory)) {
		const hit = domainFactoryInput(domain).steps.find((s) => s.port === row.port);
		if (hit)
			return { factory: `${domain}Factory`, step: hit.id, apiRequest: hit.apiRequest };
	}
	return undefined;
}

/**
 * Rewrite legacy bindings to canonical domain steps. Route rows, canonical
 * rows, Needs-you rows (needsbind owns them) and the Home counts overview
 * pass through unchanged; unmappable rows are kept for fail-closed issues.
 */
export function correctDomainBindings<T extends DomainBindingRow>(target: string, rows: T[]): T[] {
	if (isPassthroughTarget(target)) return [...rows];
	return rows.map((row) => {
		if (row.kind === 'route' || row.factory === 'NeedsYouAnswerFactory') return row;
		const ref = canonicalForRow(row);
		if (!ref || (ref.factory === row.factory && ref.step === row.step)) return row;
		return {
			...row,
			factory: ref.factory,
			step: ref.step,
			port: ref.port ?? row.port,
			apiRequest: ref.apiRequest
		};
	}) as T[];
}

/** Fail-closed issues for bindings that still use legacy or sample steps. */
export function domainCommandIssues(target: string, rows: DomainBindingRow[]): string[] {
	if (isPassthroughTarget(target)) return [];
	const issues: string[] = [];
	for (const row of rows) {
		if (row.kind === 'route' || row.factory === 'NeedsYouAnswerFactory') continue;
		const domains = legacyFactoryDomains(row.factory);
		if (row.factory === 'RemindersFactory') {
			issues.push(`Umbrella factory RemindersFactory.${row.step} is rejected; bind ReadReminders.read-reminders or ui-local state instead`);
			continue;
		}
		if (canonicalFactories.has(row.factory)) {
			const canonical = domainFactoryInput(row.factory.replace(/Factory$/, ''));
			if (!canonical.steps.some((s) => s.id === row.step))
				issues.push(`${row.factory}.${row.step} is not a canonical ${canonical.domain} step; reuse its canonical steps`);
			continue;
		}
		if (domains.length === 0) {
			if (isPageShapedFactory(row.factory))
				issues.push(`Page-shaped factory ${row.factory}.${row.step} is rejected; bind a single-operation factory, route, or ui-local state instead`);
			continue;
		}
		const canonical = domains.map((d) => `${d}Factory`).join(' or ');
		if (isSampleLabelStep(row.factory, row.step))
			issues.push(`Sample-label step ${row.factory}.${row.step} is retired; bind the canonical ${canonical} step instead`);
		else issues.push(`Legacy factory ${row.factory}.${row.step}; reuse ${canonical} canonical steps`);
	}
	return issues.sort();
}

/** Canonical ports/outputs for a target's domain, for stale pinned-type skips. */
export function isDomainProp(target: string, prop: string): boolean {
	const domain = domainForTarget(target);
	if (!domain || domain === 'NeedsYou') return false;
	return domainFactoryInput(domain).steps.some((s) => s.port === prop || s.outputs.includes(prop));
}

/**
 * Tested retirement dry run: a legacy factory may retire only when every
 * canonical factory it splits into is built and no consumer still binds it.
 * Same-name factories (AgentsFactory) retire at step level, never by name.
 */
export function planFactoryRetirement(input: RetirementInput): LegacyFactoryPlan[] {
	return [...new Set(input.legacyFactories)].sort().map((factory) => {
		const domains = legacyFactoryDomains(factory);
		const canonicals = domains.map((d) => `${d}Factory`);
		const consumers = [...(input.consumers[factory] ?? [])].sort();
		const blockers: string[] = [];
		for (const canonical of canonicals)
			if (!input.canonicalReady.has(canonical))
				blockers.push(`${canonical} has no built factory contract yet`);
		for (const consumer of consumers) blockers.push(`still consumed by ${consumer}`);
		if (domains.length > 1)
			blockers.push(`split across ${domains.join(' and ')}; retire only after every canonical domain is ready`);
		if (canonicals.includes(factory))
			blockers.push('canonical factory name reused; retire at step level after canonical steps land');
		return {
			factory,
			domains,
			canonicalFactories: canonicals,
			consumers,
			blockers: blockers.sort(),
			action: blockers.length === 0 ? 'retire-when-ready' : 'keep',
			dryRun: true as const
		};
	});
}
