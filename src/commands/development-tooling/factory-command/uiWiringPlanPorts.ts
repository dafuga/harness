// @harness-uid u_kw7hf3onif
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { isDestructiveStepMatch } from './uiWiringGuard';
import { collectionSpecFor, isCollectionProp } from './uiWiringCollections';
import { isDomainProp } from './domainRegistry';
import { resolveDomainBinding } from './domainRegistryPlan';
import {
	NEEDS_READ_FACTORY,
	NEEDS_READ_PORT,
	NEEDS_READ_STEP,
	NEEDS_SUBMIT_FACTORY,
	NEEDS_SUBMIT_PORT,
	NEEDS_SUBMIT_STEP
} from './uiWiringNeedsCommand';
import { wiringTypedIssue } from './uiWiringNeedsTyped';
import type { typedCatalogue } from './uiWiringTypedBind';

const stepPortsSchema = z.object({
	name: z.string(),
	steps: z.array(
		z.object({
			id: z.string(),
			inputs: z.array(z.string()).default([]),
			outputs: z.array(z.string()).default([])
		})
	)
});
const factorySegment = /^[A-Za-z][\w-]{0,95}$/;
const placeholderPort = /^(unresolved|unknown|missing|none|tbd|todo|n\/a)$/i;
const normPort = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();

function stripPortSuffix(portName: string, kind: 'action' | 'field'): string {
	const base = normPort(portName);
	const stripped =
		kind === 'action'
			? base.replace(/(?:request|input)$/, '')
			: base.replace(/(?:response|result|value|output)$/, '');
	return stripped || base;
}

function resolveSafeFactoryFile(root: string, factory: string): string | null {
	let cur = root;
	for (const part of ['designs', 'factories', factory, 'factory.json']) {
		cur = join(cur, part);
		const info = lstatSync(cur);
		if (info.isSymbolicLink() || info.size > 4 * 1024 * 1024) return null;
	}
	return lstatSync(cur).isFile() ? cur : null;
}

function readStepPorts(root: string, factory: string, step: string) {
	if (!factorySegment.test(factory) || !factorySegment.test(step)) return null;
	try {
		const file = resolveSafeFactoryFile(root, factory);
		if (!file) return null;
		const parsed = stepPortsSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
		if (!parsed.success || parsed.data.name !== factory) return null;
		return parsed.data.steps.find((s) => s.id === step) ?? null;
	} catch {
		return null;
	}
}

function pickCanonicalPort(
	port: string,
	kind: 'action' | 'field',
	declared: string[],
	opposite: string[]
): string {
	if (!declared.length || declared.includes(port) || opposite.includes(port)) return port;
	const exact = declared.filter((p) => normPort(p) === normPort(port));
	if (exact.length === 1) return exact[0];
	if (exact.length > 1) return port;
	const rowBase = stripPortSuffix(port, kind);
	const canon = declared.filter((p) => stripPortSuffix(p, kind) === rowBase);
	return canon.length === 1 ? canon[0] : port;
}

const readAskAliases = new Set(['openAsks', 'title', 'question', 'options', 'confirm', 'ask']);
const submitChoiceAliases = new Set(['option', 'text', 'answer', 'submitAnswer']);
const sendChiefAliases = new Set(['message', 'sendChiefMessage', 'draft', 'buttonSend']);
const submitFeedbackAliases = new Set(['feedback', 'submitFeedback', 'buttonPrimary']);

function canonicalDeclaredPort(
	row: { kind: 'action' | 'field'; factory: string; step: string; port: string },
	declared: string[]
): string | null {
	if (
		row.kind === 'field' &&
		row.factory === NEEDS_READ_FACTORY &&
		row.step === NEEDS_READ_STEP &&
		declared.includes(NEEDS_READ_PORT) &&
		readAskAliases.has(row.port)
	)
		return NEEDS_READ_PORT;
	if (
		row.kind === 'field' &&
		row.factory === 'ReadOverviewStatus' &&
		row.step === 'read-overview-status' &&
		declared.includes('overview') &&
		row.port === 'status'
	)
		return 'overview';
	if (row.kind !== 'action') return null;
	if (row.factory === NEEDS_SUBMIT_FACTORY && row.step === NEEDS_SUBMIT_STEP && declared.includes(NEEDS_SUBMIT_PORT) && submitChoiceAliases.has(row.port))
		return NEEDS_SUBMIT_PORT;
	if (row.factory === 'SendChiefMessage' && row.step === 'send-chief-message' && declared.includes('text') && sendChiefAliases.has(row.port))
		return 'text';
	if (row.factory === 'SubmitFeedback' && row.step === 'submit-feedback' && declared.includes('screenshot') && submitFeedbackAliases.has(row.port))
		return 'screenshot';
	return null;
}

export function correctDeclaredStepPort<
	T extends { kind: 'action' | 'field' | 'route'; factory: string; step: string; port: string }
>(root: string, row: T): T {
	if (row.kind === 'route' || row.factory === 'route' || row.factory === 'ui-local' || placeholderPort.test(row.port))
		return row;
	const ports = readStepPorts(root, row.factory, row.step);
	if (!ports) return row;
	const declared = row.kind === 'action' ? ports.inputs : ports.outputs;
	const opposite = row.kind === 'action' ? ports.outputs : ports.inputs;
	const nextPort =
		canonicalDeclaredPort({ ...row, kind: row.kind }, declared) ?? pickCanonicalPort(row.port, row.kind, declared, opposite);
	return nextPort === row.port ? row : { ...row, port: nextPort };
}

export type PlanRow = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
};

export type PlanCatalogue =
	| Exclude<ReturnType<typeof typedCatalogue>, { error: string } | null>['catalogue']
	| null;

export type PlanRowContext = {
	root: string;
	target: string;
	hasTypedError: boolean;
	catalogue: PlanCatalogue;
	hasAdjustment: boolean;
	issues: string[];
	fallbackKeys: Set<string>;
};

function isRejectedDestructive(row: PlanRow): boolean {
	return (
		row.kind !== 'field' &&
		row.factory !== 'route' &&
		isDestructiveStepMatch(`${row.label} ${row.selector} ${row.prop}`, `${row.step} ${row.port}`)
	);
}

function isBlockedByTypedError(hasTypedError: boolean, row: PlanRow): boolean {
	if (!hasTypedError) return false;
	return row.kind !== 'route' || Boolean(row.apiRequest && row.apiRequest !== 'local only');
}

function resolveBindingEntry(ctx: PlanRowContext, row: PlanRow) {
	try {
		const {
			row: chosen,
			owner,
			fallbackPreserved
		} = resolveDomainBinding(ctx.root, ctx.target, row, ctx.catalogue);
		if (fallbackPreserved) ctx.fallbackKeys.add(`${chosen.factory}/${chosen.step}`);
		const resolved = [{ ...chosen, ...owner }];
		if (!ctx.catalogue) return resolved;
		const isUiLocal = chosen.factory === 'ui-local' && chosen.apiRequest === 'local only';
		const list = collectionSpecFor(ctx.target);
		const rowRoute = list?.factory === 'ReadTasks' && list.key === 'id' && chosen.component === list.component &&
			chosen.kind === 'route' && chosen.factory === 'route' && chosen.route === '/tasks/:id' && chosen.prop === 'openTask';
		const isOwned = rowRoute ||
			ctx.hasAdjustment ||
			isUiLocal ||
			isCollectionProp(ctx.target, chosen.prop) ||
			isDomainProp(ctx.target, chosen.prop);
		const issue = wiringTypedIssue(ctx.root, ctx.catalogue, chosen, isOwned, ctx.target);
		if (!issue) return resolved;
		ctx.issues.push(issue);
		if (chosen.apiRequest?.includes('/api/tasks') && owner.moduleSha256) return resolved;
		return [];
	} catch {
		ctx.issues.push(
			`Unverified ${row.kind} ${row.label} → ${row.factory} / ${row.step} / ${row.port}`
		);
		return [];
	}
}

export function resolvePlannedRow(ctx: PlanRowContext, rawRow: PlanRow) {
	const row = correctDeclaredStepPort(ctx.root, rawRow);
	if (isRejectedDestructive(row)) {
		ctx.issues.push(
			`Destructive step ${row.factory}.${row.step} cannot bind to non-destructive element ${row.label}`
		);
		return [];
	}
	if (isBlockedByTypedError(ctx.hasTypedError, row)) return [];
	return resolveBindingEntry(ctx, row);
}
