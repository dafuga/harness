// Refuse a page file at plan time when a name, grant or argument does not resolve.
import { valueSources, type Condition, type PageValue } from './pageValues';
import type { PageNode, WorkspaceAction, WorkspaceRules, WorkspaceView } from './workspaceViews';

const roots = [
	...['copy', 'local', 'form', 'data', 'status', 'modules', 'values', 'actions', 'page'],
	...['event', 'args']
];
function has(items: object, key: string | undefined, source: string) {
	if (!key || !Object.hasOwn(items, key)) throw Error('Unknown page source ' + source);
}
function permit(names: readonly string[], key: string) {
	if (!names.includes(key)) throw Error('Missing page grant ' + key);
}

function sourceChecker(plan: WorkspaceView, rules: WorkspaceRules) {
	return (source: string, extra: readonly string[], values = plan.values) => {
		const [root = '', key, field, ...deeper] = source.split('.');
		if (extra.includes(root)) return;
		const exact = (length: number) => {
			if (source.split('.').length !== length) throw Error('Invalid page source ' + source);
		};
		if (root === 'copy') has(plan.copy, key, source);
		else if (root === 'values') has(values, key, source);
		else if (root === 'local') (exact(2), has(plan.local, key, source));
		else if (root === 'actions') (exact(2), has(plan.actions, key, source));
		else if (root === 'status') (exact(2), has(plan.queries, key, source));
		else if (root === 'page') (exact(2), has({ busy: 0, failure: 0 }, key, source));
		else if (root === 'form') {
			exact(3);
			has(plan.forms, key, source);
			has(plan.forms[key!]!, field, source);
		} else if (root === 'data') {
			has(plan.queries, key, source);
			if (field) has(plan.queries[key!]!.select, field, source);
			if (deeper.length) throw Error('Invalid page source ' + source);
		} else if (root === 'modules') {
			if (!key || !plan.modules.includes(key)) throw Error('Unknown page source ' + source);
			if (!field || !rules.modules[key]!.reads.includes(field))
				throw Error('Unknown module field ' + source);
		} else throw Error('Unknown page source ' + source);
	};
}
type Check = (source: string, extra: readonly string[]) => void;

function actionSources(action: WorkspaceAction): string[] {
	const read = (items: Record<string, PageValue> = {}) =>
		Object.values(items).flatMap(valueSources);
	if ('operation' in action) return read(action.body);
	if ('call' in action) return read(action.with);
	if ('local' in action && action.to !== undefined) return valueSources(action.to);
	return [];
}
/** Arguments an action expects, including those of the actions that follow it. */
function expected(plan: WorkspaceView, name: string, seen: string[] = []): string[] {
	if (seen.includes(name)) throw Error('Page actions repeat ' + name);
	has(plan.actions, name, 'actions.' + name);
	const action = plan.actions[name]!;
	return [
		...actionSources(action)
			.filter((source) => source.startsWith('args.'))
			.map((source) => source.split('.')[1]!),
		...(action.then ?? []).flatMap((next) => expected(plan, next, [...seen, name]))
	];
}

function checkUse(
	plan: WorkspaceView,
	check: Check,
	input: PageValue | Condition,
	names: string[]
) {
	const handled = (name: string, given: string[]) => {
		for (const arg of expected(plan, name))
			if (!given.includes(arg)) throw Error('Missing argument ' + arg + ' for action ' + name);
	};
	const visit = (item: unknown): void => {
		if (!item || typeof item !== 'object') return;
		if ('literal' in item) return;
		if ('action' in item && typeof item.action === 'string') {
			handled(item.action, Object.keys('with' in item ? (item.with as object) : {}));
			return;
		}
		if ('then' in item && typeof item.then === 'string') bare(item.then);
		if ('otherwise' in item && typeof item.otherwise === 'string') bare(item.otherwise);
		Object.values(item).forEach(visit);
	};
	const bare = (source: string) => {
		if (source.startsWith('actions.')) handled(source.slice(8), []);
	};
	for (const source of valueSources(input)) check(source, names);
	if (typeof input === 'string') bare(input);
	visit(input);
}

function checkActions(plan: WorkspaceView, rules: WorkspaceRules, check: Check) {
	const moduleCall = (target: string) => {
		const [name, call] = target.split('.') as [string, string];
		if (!plan.modules.includes(name) || !rules.modules[name]!.calls.includes(call))
			throw Error('Unknown module call ' + target);
	};
	for (const [name, action] of Object.entries(plan.actions)) {
		expected(plan, name);
		if (action.when !== undefined)
			for (const source of valueSources(action.when)) {
				if (source === 'actions.' + name) throw Error('Page actions repeat ' + name);
				check(source, []);
			}
		for (const source of actionSources(action)) check(source, ['event', 'args']);
		if ('local' in action) has(plan.local, action.local, 'local.' + action.local);
		if ('form' in action) check('form.' + action.form, []);
		if ('reset' in action) has(plan.forms, action.reset, 'form.' + action.reset);
		if ('navigate' in action && !rules.pages.includes(action.navigate))
			throw Error('Unknown page ' + action.navigate);
		if ('call' in action) moduleCall(action.call);
		if ('operation' in action) checkOperation(plan, rules, action, moduleCall);
	}
}
function fixed(rules: WorkspaceRules, name: string, method: string) {
	const operation = Object.hasOwn(rules.operations, name) ? rules.operations[name] : undefined;
	if (!operation || operation.method !== method || operation.path.includes(':'))
		throw Error('Expected fixed ' + method + ' operation ' + name);
	return operation;
}
// Local view state never leaves the browser. What a person typed is sent only from a named form.
function checkOperation(
	plan: WorkspaceView,
	rules: WorkspaceRules,
	action: Extract<WorkspaceAction, { operation: string }>,
	moduleCall: (target: string) => void
) {
	fixed(rules, action.operation, 'POST');
	permit(rules.grants.write, action.operation);
	for (const source of actionSources(action))
		if (!['event', 'args', 'data', 'form', 'modules'].includes(source.split('.')[0]!))
			throw Error('Invalid binding ' + source);
	const fields = Object.keys(action.body);
	if (fields.some((field) => fields.some((other) => field.startsWith(other + '.'))))
		throw Error('Overlapping body fields');
	for (const name of action.refresh ?? []) has(plan.queries, name, 'data.' + name);
	if (action.reply) moduleCall(action.reply);
}

function checkLayout(plan: WorkspaceView, check: Check) {
	const visit = (nodes: PageNode[], names: string[]) => {
		for (const node of nodes) {
			let inner = names;
			if (node.each) {
				check(node.each.from, names);
				const alias = node.each.as!;
				if (roots.includes(alias) || names.includes(alias))
					throw Error('Row name already in use: ' + alias);
				inner = [...names, alias];
			}
			if (node.when !== undefined) checkUse(plan, check, node.when, inner);
			for (const input of Object.values(node.props ?? {})) checkUse(plan, check, input, inner);
			for (const children of Object.values(node.slots ?? {})) visit(children, inner);
		}
	};
	visit(plan.layout, []);
}

export function checkWorkspaceView(plan: WorkspaceView, rules: WorkspaceRules) {
	const { grants } = rules;
	for (const name of plan.modules) {
		if (!Object.hasOwn(rules.modules, name)) throw Error('Unknown page module ' + name);
		for (const need of rules.modules[name]!.needs)
			permit([...grants.read, ...grants.queries, ...grants.write], need);
	}
	for (const query of Object.values(plan.queries)) {
		const { query: args } = fixed(rules, query.operation, 'GET');
		permit(grants.queries, query.operation);
		for (const name of Object.keys(query.args ?? {}))
			if (!args.includes(name)) throw Error('Unknown query argument ' + name);
		for (const reply of Object.values(query.fallback ?? {}))
			if (Object.keys(reply).sort().join() !== Object.keys(query.select).sort().join())
				throw Error('A fallback must give every selected field of ' + query.operation);
	}
	const check = sourceChecker(plan, rules);
	const earlier: WorkspaceView['values'] = {};
	for (const [name, input] of Object.entries(plan.values)) {
		checkUse(plan, (source, rows) => check(source, rows, earlier), input, []);
		earlier[name] = input;
	}
	checkActions(plan, rules, check);
	checkLayout(plan, check);
}

export function workspaceComponents(plan: WorkspaceView) {
	const names = new Set<string>();
	const visit = (nodes: PageNode[]) => {
		for (const node of nodes) {
			names.add(node.component);
			Object.values(node.slots ?? {}).forEach(visit);
		}
	};
	visit(plan.layout);
	return [...names];
}
