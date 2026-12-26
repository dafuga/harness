// @harness-uid u_kmq5azbove
import { getContext, setContext, onMount } from 'svelte';
import { identifier } from './recordSchema';
import {
	pageActions,
	loadView,
	type PageBindings,
	type PageIO,
	type PageView,
	type ViewState
} from './pageActions';

type Scalar = string | number | boolean | null;
type Scope = {
	page: string;
	plan: PageView;
	data: ViewState;
	io: PageIO;
	writable: boolean;
	commit(data: ViewState): void;
	pending?(active: boolean): void;
	failed?(): void;
	unavailable?(): void;
};
type Action = PageBindings['actions'][string];
const context = Symbol.for('@harness/engine/components');

// The host owns the reactive snapshot and the verified session. Never cache either globally.
export function componentEngine(current: () => Scope | null) {
	function scope() {
		const state = current();
		if (!state) throw Error('Page data unavailable');
		return state;
	}
	function source(plan: PageView, name: string, id: string) {
		identifier.parse(name);
		if (id === 'me' && plan.use?.includes(name)) return plan.queries[name]!.select;
		if (Object.hasOwn(plan.records, name) && plan.records[name]!.id === id)
			return plan.records[name]!.fields;
		throw Error('Unknown page record');
	}
	async function execute(action: Action, input: object) {
		const state = scope();
		if (!state.writable) throw Error('Read-only session');
		const { page, plan, io, data } = state;
		const bindings = {
			records: plan.records,
			queries: plan.queries,
			local: {},
			actions: { execute: action }
		};
		state.pending?.(true);
		try {
			const change = await pageActions(page, bindings, io)('execute', input, data);
			if (change.data) state.commit(change.data);
			return change.reply;
		} catch (error) {
			state.failed?.();
			throw error;
		} finally {
			state.pending?.(false);
		}
	}
	return {
		get writable() {
			return current()?.writable === true;
		},
		use(name: string, id: string) {
			const { plan } = scope();
			const fields = source(plan, name, id);
			const record: Record<string, unknown> = {};
			for (const key of Object.keys(fields)) {
				Object.defineProperty(record, key, {
					enumerable: true,
					get() {
						const state = current();
						return state?.plan === plan ? state.data[name]?.[key] : undefined;
					}
				});
			}
			return Object.freeze(record);
		},
		async update(name: string, id: string, changes: Record<string, Scalar>) {
			const { plan } = scope();
			const fields = source(plan, name, id);
			const keys = Object.keys(changes);
			if (!keys.length || keys.some((key) => !Object.hasOwn(fields, key)))
				throw Error('Unknown field');
			if (Object.hasOwn(plan.records, name)) {
				const mapped = Object.fromEntries(keys.map((key) => [fields[key]!, 'event.' + key]));
				return execute({ record: name, changes: mapped }, changes);
			}
			const key = keys[0]!;
			const operation = plan.queries[name]!.write?.[key];
			if (keys.length !== 1 || !operation) throw Error('Expected a single writable field');
			return execute(
				{ operation, body: { [fields[key]!]: 'event.' + key }, refresh: name },
				changes
			);
		},
		// Only registered, page-authorized POST operations can reach a factory.
		async run(operation: string, input: Record<string, Scalar> = {}) {
			identifier.parse(operation);
			if (operation === 'sharePage') throw Error('Reserved operation');
			const body = Object.fromEntries(
				Object.keys(input).map((key) => [identifier.parse(key), 'event.' + key])
			);
			return execute({ operation, body }, input);
		}
	};
}
export function provideEngine(current: () => Scope | null) {
	// Refresh visible, signed-in resources after edits on another device. Never replace a
	// newer snapshot, an in-flight write, or another account with an old read.
	onMount(() => {
		const plan = current()?.plan;
		if (!plan || plan.shell || (!plan.use?.length && !Object.keys(plan.records).length)) return;
		let stopped = false,
			reading = false;
		async function reconcile() {
			const state = current();
			if (document.hidden || stopped || reading || !state?.writable) return;
			reading = true;
			const stillCurrent = () => {
				const latest = current();
				return (
					!stopped && latest?.writable && latest.plan === state.plan && latest.data === state.data
				);
			};
			try {
				const data = await loadView(state.page, state.plan, state.io);
				if (stillCurrent()) state.commit(data);
			} catch (error) {
				const status = error instanceof Error && 'status' in error ? Number(error.status) : NaN;
				if (stillCurrent() && [401, 403, 404].includes(status)) state.unavailable?.();
			} finally {
				reading = false;
			}
		}
		const timer = setInterval(reconcile, 30000);
		window.addEventListener('focus', reconcile);
		document.addEventListener('visibilitychange', reconcile);
		return () => {
			stopped = true;
			clearInterval(timer);
			window.removeEventListener('focus', reconcile);
			document.removeEventListener('visibilitychange', reconcile);
		};
	});
	return setContext(context, componentEngine(current));
}
export function useEngine() {
	const engine = getContext<ReturnType<typeof componentEngine>>(context);
	if (!engine) throw Error('Missing page engine');
	return engine;
}
