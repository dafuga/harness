// @harness-uid u_vzfxecme2o
// A plan binds effects independently of callbacks. Only a trusted plan can install server callbacks.
import { z } from 'zod';
import type { Effects } from '../packages/engine/src/lib/development-tooling/testing';
import type { PreferencePersistence } from './DesignFactory.database.types';
import { revisionStore } from '../packages/engine/src/lib/development-tooling/runtime';
import type { Principal } from '../packages/engine/src/index';

import { wireActions, fieldPolicy, mutation, transport } from '../packages/engine/src/index';
export { fieldPolicy };
export const baseFields = ['waitingOnly', 'reverseOrder'].map((name) =>
	fieldPolicy.parse({
		name,
		location: 'account',
		type: 'boolean',
		read: 'owner',
		write: 'ownerWithGrant'
	})
);
export const actionPlan = mutation.extend({
	clientClick: z.enum(['ClickCountFactory', 'none']),
	clientChange: z.enum(['ViewHistoryFactory', 'none']),
	serverClick: z.enum(['ButtonReceiptFactory', 'none']),
	serverChange: z.enum(['PreferenceHistoryFactory', 'none'])
});
export const initial = actionPlan.parse({
	target: 'waitingOnly',
	update: 'toggle',
	local: true,
	save: true,
	clientClick: 'ClickCountFactory',
	clientChange: 'ViewHistoryFactory',
	serverClick: 'ButtonReceiptFactory',
	serverChange: 'PreferenceHistoryFactory'
});
const { command, envelope, accept } = transport('plans.preference', 'ListRow.buttonTapped');
export { envelope };

const change = (plan: typeof initial, old: boolean) =>
	plan.update === 'toggle' ? !old : plan.update === 'on';
const defaults = (fields: typeof baseFields): Record<string, boolean> =>
	Object.fromEntries(fields.map((f) => [f.name, false]));
const serverState = (fields: typeof baseFields) => ({
	user: defaults(fields.filter((f) => f.location === 'account')),
	receipts: [] as string[],
	history: [] as string[]
});
function operation<T extends keyof typeof dependencies>(factory: T, effects?: Effects) {
	const module = dependencies[factory];
	effects?.trigger(factory);
	effects?.module(module);
	return implementations[module];
}
const implementations = {
	countButtonClicks: (count: number) => count + 1,
	recordViewChange: (log: string[], label: string) => [...log, label],
	acceptButtonEvent: (receipts: string[], id: string) => [...receipts, id],
	recordPreferenceChange: (log: string[], label: string) => [...log, label]
};
export const mockSession: Principal = {
	actor: 'mock-owner',
	owner: 'mock-owner',
	workspace: 'plans',
	grants: ['plans:act', 'preferences:read', 'preferences:write']
};
export function backend(definition: z.input<typeof actionPlan>) {
	return install({ [primary]: definition });
}
export function install(
	definition: Record<string, z.input<typeof actionPlan>>,
	fields: typeof baseFields = baseFields,
	storage?: PreferencePersistence,
	effects?: Effects
) {
	const { bindings, gaps, policies } = wire(definition, undefined, fields);
	const records = revisionStore(serverState(policies), 'mock:', storage);
	function request(raw: unknown, session: Principal | null) {
		const input = command.parse(raw);
		const plan = bindings[input.control];
		if (
			!Object.hasOwn(bindings, input.control) ||
			!plan ||
			gaps.some((g) => g.controls.includes(input.control))
		)
			throw Error('Unwired');
		const key = plan.target;
		const field = policies.find((f) => f.name === key)!;
		accept(plan, field, input);
		if (
			!session ||
			session.actor !== 'mock-owner' ||
			session.actor !== session.owner ||
			session.workspace !== 'plans' ||
			!session.grants.includes('plans:act') ||
			(field.read === 'ownerWithGrant' && !session.grants.includes('preferences:read')) ||
			(plan.save && (field.write === 'never' || !session.grants.includes('preferences:write')))
		)
			throw Error('Refused');
		return records.commit(input, (previous) => {
			const next = { ...previous };
			const answer: string[] = [];
			if (plan.serverClick !== 'none') {
				next.receipts = operation(plan.serverClick, effects)(previous.receipts, input.id);
				answer.push('Server · click → ' + plan.serverClick);
			}
			if (plan.save) {
				const value = plan.sendValue ? input.value! : change(plan, previous.user[key]!);
				next.user = { ...previous.user, [key]: value };
				effects?.write('user.' + key, value);
				const label = 'user.' + key + ' = ' + value;
				answer.push('Server · ' + label);
				if (previous.user[key] !== value && plan.serverChange !== 'none') {
					next.history = operation(plan.serverChange, effects)(previous.history, label);
					answer.push('Server · value changed → ' + plan.serverChange);
				}
			}
			return { state: next, answer };
		});
	}
	return { request, snapshot: records.snapshot };
}

// The downloadable mock uses a fresh server simulation for each plan, with no network or live identities.
export function preview(
	definition: z.input<typeof actionPlan>,
	principal: Principal | null = mockSession
) {
	return interactive({ [primary]: definition }, principal);
}
export function interactive(
	definition: Record<string, z.input<typeof actionPlan>>,
	principal: Principal | null = mockSession,
	fields: typeof baseFields = baseFields,
	remote?: Record<string, boolean>,
	effects?: Effects
) {
	const { bindings, gaps, policies } = wire(definition, undefined, fields);
	const server = install(bindings, policies, undefined, effects);
	let current = primary;
	let sent: ReturnType<typeof envelope> = null;

	let view = { ...defaults(policies), ...remote },
		clicks = 0,
		sequence = 0,
		history: string[] = [],
		trace: string[] = [];
	function snapshot() {
		return structuredClone({
			control: current,
			sent,
			plan: bindings[current],
			view,
			clicks,
			history,
			trace,
			server: server.snapshot()
		});
	}
	function press(control: string = primary) {
		const plan = bindings[control];
		if (!Object.hasOwn(bindings, control) || !plan) return snapshot();
		if (gaps.some((g) => g.controls.includes(control))) throw Error('Unwired');
		current = control;
		const key = plan.target;
		const before = view[key]!,
			value = change(plan, before);
		trace = [];
		if (plan.clientClick !== 'none') {
			clicks = operation(plan.clientClick, effects)(clicks);
			trace.push('Client · click → ' + plan.clientClick);
		}
		if (plan.local) {
			const label = 'view.' + key + ' = ' + value;
			view = { ...view, [key]: value };
			effects?.write('view.' + key, value);

			trace.push('Client · ' + label);
			if (before !== value && plan.clientChange !== 'none') {
				history = operation(plan.clientChange, effects)(history, label);
				trace.push('Client · value changed → ' + plan.clientChange);
			}
		}
		sent = envelope(plan, control, view, server.snapshot().revision, String(++sequence));
		if (!remote && sent) {
			effects?.request(sent);
			try {
				const result = server.request(sent, principal);
				if (!result.applied) throw Error(result.reason);
				trace.push(...result.answer);
			} catch {
				view = { ...view, [key]: before };
				effects?.write('view.' + key, before);
				trace.push('Server refused · client value restored');
			}
		}
		return snapshot();
	}
	return { snapshot, press };
}

// These are the page's exposed interaction ports. Repeated cards use the same plan for each row.
export const controls = {
	'ListRow.buttonTapped': 'Change display preference',
	'PlanCard.open': 'Open plan',
	'ListRow.open': 'Open checklist step',
	'Modal.onClose': 'Close detail',
	'EmptyMessage.retry': 'Retry loading',
	'AppShell.account.open': 'Open profile',
	'AppShell.onNavigate': 'Navigate',
	'AppShell.onScopeChange': 'Change scope',
	'AppShell.onOpenVault': 'Open vault'
};
export const primary = 'ListRow.buttonTapped';
export const initialBindings = { [primary]: initial };
export const dependencies = {
	ClickCountFactory: 'countButtonClicks',
	ViewHistoryFactory: 'recordViewChange',
	ButtonReceiptFactory: 'acceptButtonEvent',
	PreferenceHistoryFactory: 'recordPreferenceChange'
} as const;
export function wire(
	input: Record<string, z.input<typeof actionPlan>>,
	modules: string[] = Object.keys(implementations),
	fields: typeof baseFields = baseFields
) {
	const bindings = z.record(z.string(), actionPlan).parse(input);
	return wireActions(bindings, fields, controls, dependencies, modules);
}
