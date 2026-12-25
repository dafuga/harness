// Runs one workspace page from its plan. The host supplies the state object, so a reactive
// host (Svelte) and a plain test use the same code.
import { holds, readValue, scalar, sourceAt, type Condition, type PageValue } from './pageValues';
import type { PageRunnerOptions, PageState } from './pageRunner.types';
import type { WorkspaceAction, WorkspaceQuery, WorkspaceView } from './workspaceViews';
export type { PageModules, PageRunnerOptions, PageState } from './pageRunner.types';

const unconfirmed = 'Could not confirm this change. Reload to check.';

export function pageState(plan: WorkspaceView): PageState {
	return {
		local: { ...plan.local },
		form: structuredClone(plan.forms),
		data: Object.fromEntries(Object.keys(plan.queries).map((name) => [name, null])),
		status: Object.fromEntries(Object.keys(plan.queries).map((name) => [name, 'loading'])),
		page: { busy: false, failure: '' }
	};
}
function required(input: unknown, source: string) {
	const found = sourceAt(input, source);
	if (found === undefined) throw Error('Unavailable page field ' + source);
	return found;
}
/** Only the fields a page names are kept from a reply. */
function selected(reply: unknown, select: WorkspaceQuery['select']) {
	return Object.fromEntries(
		Object.entries(select).map(([name, rule]) => {
			if (typeof rule === 'string') return [name, required(reply, rule)];
			if ('optional' in rule) return [name, sourceAt(reply, rule.from) ?? null];
			const rows = required(reply, rule.from);
			if (!Array.isArray(rows)) throw Error('Expected rows in ' + rule.from);
			const pick = (row: unknown) =>
				Object.fromEntries(Object.entries(rule.rows).map(([k, v]) => [k, required(row, v)]));
			return [name, rows.map(pick)];
		})
	);
}
/** Only named scalars leave the browser. */
function outboundBody(body: Record<string, PageValue>, scope: Record<string, unknown>) {
	const result: Record<string, unknown> = {};
	for (const [field, source] of Object.entries(body)) {
		const parts = field.split('.');
		const last = parts.pop()!;
		let target = result;
		for (const part of parts) target = (target[part] ??= {}) as Record<string, unknown>;
		target[last] = scalar.parse(readValue(source, scope));
	}
	return result;
}

export function pageRunner({ page, plan, io, modules, state, navigate }: PageRunnerOptions) {
	let open = true;
	const scope: Record<string, unknown> = { copy: plan.copy, modules, ...liveState(state) };
	scope.values = getters(plan.values, (input) => readValue(input, scope));
	scope.actions = getters(plan.actions, (action, name) => {
		if ('navigate' in action && !navigate) return undefined;
		if (action.when !== undefined && !holds(action.when, scope)) return undefined;
		return (event?: unknown, args: object = {}) => run(name, event, args);
	});
	const call = (target: string, input: unknown) => {
		const [name, method] = target.split('.') as [string, string];
		const found = (modules[name] as Record<string, unknown>)[method];
		if (typeof found !== 'function') throw Error('Unavailable module call ' + target);
		return found.call(modules[name], input);
	};
	async function read(name: string) {
		const query = plan.queries[name]!;
		const args = Object.entries(query.args ?? {}).map(([key, item]) => ['q.' + key, item]);
		try {
			const reply = await io({ page, operation: query.operation, ...Object.fromEntries(args) });
			return selected(reply, query.select);
		} catch (error) {
			const code = String((error as { code?: unknown } | null)?.code ?? '');
			const known = query.fallback;
			if (known && Object.hasOwn(known, code)) return { ...known[code] };
			throw error;
		}
	}
	async function refresh(name: string) {
		const next = await read(name);
		if (!open) return;
		state.data[name] = next;
		state.status[name] = 'ready';
	}
	/** Each source loads on its own: one that fails leaves the rest of the page usable. */
	const load = () =>
		Promise.all(
			Object.keys(plan.queries).map((name) =>
				refresh(name).catch(() => {
					if (open) state.status[name] = 'failed';
				})
			)
		);
	async function perform(action: WorkspaceAction, event: unknown, args: object) {
		const inner = { ...scope, event, args };
		if ('local' in action)
			state.local[action.local] = scalar.parse(
				action.to === undefined ? event : readValue(action.to, inner)
			);
		else if ('form' in action) {
			const [form, field] = action.form.split('.') as [string, string];
			state.form[form]![field] = scalar.parse(event);
		} else if ('reset' in action) state.form[action.reset] = { ...plan.forms[action.reset] };
		else if ('navigate' in action) navigate?.(action.navigate);
		else if ('call' in action) {
			const given = Object.entries(action.with ?? {});
			// Called before any wait: some browsers only allow a prompt straight from the tap.
			await call(
				action.call,
				Object.fromEntries(given.map(([name, input]) => [name, readValue(input, inner)]))
			);
		} else {
			const reply = await io(
				{ page, operation: action.operation },
				outboundBody(action.body, inner)
			);
			if (!open) return;
			if (action.reply) await call(action.reply, reply);
			for (const name of action.refresh ?? []) await refresh(name);
		}
	}
	// Requests and calls that can fail visibly take turns. Everything else answers at once.
	async function run(name: string, event: unknown, args: object): Promise<void> {
		const action = plan.actions[name]!;
		const waits = 'operation' in action || action.failure !== undefined;
		if (waits) {
			if (state.page.busy) return;
			state.page.busy = true;
			state.page.failure = '';
		}
		try {
			await perform(action, event, args);
		} catch (error) {
			if (!waits) throw error;
			if (open) state.page.failure = action.failure ?? unconfirmed;
			return;
		} finally {
			if (waits) state.page.busy = false;
		}
		if (open) for (const next of action.then ?? []) await run(next, event, args);
	}
	return {
		start() {
			for (const name of plan.modules) modules[name]?.start?.();
			return load();
		},
		stop() {
			open = false;
		},
		vm: {
			read: (input: PageValue, rows: object = {}) => readValue(input, { ...scope, ...rows }),
			holds: (input: Condition, rows: object = {}) => holds(input, { ...scope, ...rows }),
			rows: (source: string, rows: object = {}) => {
				const found = sourceAt({ ...scope, ...rows }, source);
				return Array.isArray(found) ? found : [];
			}
		}
	};
}
/** Keep the host's own object behind each name so its reads stay live. */
function liveState(state: PageState) {
	const { local, form, data, status, page } = state;
	return { local, form, data, status, page };
}
function getters<T>(items: Record<string, T>, read: (item: T, name: string) => unknown) {
	const target = {};
	for (const [name, item] of Object.entries(items))
		Object.defineProperty(target, name, { enumerable: true, get: () => read(item, name) });
	return target;
}
