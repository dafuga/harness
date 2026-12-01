// @harness-uid u_m37jyqx7i7
import type {
	ComponentManifest,
	ContractItem
} from '../../src/core/development-tooling/unitTypes.types';
import type { CoverageEntry, CoverageRow, Operation } from './coverage.types';

const specialType =
	/\b(?:ArrayBuffer(?:View)?|BigInt|Buffer|Uint\d+Array|DataView|Map|Set|Date|RegExp|URL(?:SearchParams)?|Request|Response|Headers|ReadableStream|WritableStream|AsyncIterable|AsyncGenerator|EventEmitter|Abort(?:Signal|Controller)|(?:Remote)?WebSocket|Subprocess|ChildProcess|PromiseLike|Symbol|bigint|Proxy)\b/i;
const literalType =
	/^(?:(?:readonly\s+)?(?:string|number|boolean|unknown|null|undefined|void|never|object|Json(?:Value|Object|Array))(?:\[\])?|['"].*?['"])(?:\s*\|\s*|$)/i;
const browserOnly =
	/\b(?:focus(?:ed)?|hover|keyboard|shortcut|drag|drop|screenshot|visual|layout|spacing|scroll|overflow|animation|download|uploaded?|media|audio|video|canvas|chart|responsive|aria-live|attribute|styling|color|tooltip)\b/i;

export function coverageKind(kind: string): string {
	if (kind === 'function') return 'Functions';
	if (kind === 'validator' || kind === 'serializer') return 'Validators / serializers';
	if (kind === 'service' || kind === 'repository') return 'Services / repositories';
	if (kind === 'component') return 'UI components';
	if (kind === 'command') return 'CLI commands';
	if (kind === 'adapter') return 'Adapters';
	return 'Other kinds';
}

export function contractRows(
	entry: CoverageEntry,
	catalog: Map<string, CoverageEntry>,
	scenarioOwners: Map<string, number>
): CoverageRow[] {
	const { manifest: unit, kind } = entry;
	if (kind === 'component') return componentRows(entry, scenarioOwners);
	const {
		operations = [],
		initialization = [],
		errors,
		snippets = [],
		storage = []
	} = unit.contract;
	const rows = operations.flatMap((operation) => operationRows(unit, operation, catalog));
	rows.push(
		...initialization.map(({ name }) => ({ case: name, gap: 'constructor outcome or lifecycle' }))
	);
	rows.push(...snippets.map(({ name }) => ({ case: name, gap: 'callback or snippet behavior' })));
	rows.push(
		...storage.map(({ name }) => ({ case: name, gap: 'storage state or schema invariant' }))
	);
	const scopedErrors = new Set(
		operations.flatMap((operation) => operation.errors.map(({ name }) => name))
	);
	rows.push(
		...errors
			.filter(({ name }) => !scopedErrors.has(name))
			.map(({ name }) => ({ case: `error:${name}`, gap: 'unbound error trigger' }))
	);
	if (!rows.length && unit.contract.outputs.length)
		rows.push({
			case: 'declared boundary',
			gap: 'no declared callable or registered browser target'
		});
	return rows;
}

function operationRows(
	unit: ComponentManifest,
	operation: Operation,
	catalog: Map<string, CoverageEntry>
): CoverageRow[] {
	const { name, inputs, outputs, errors } = operation;
	const initialization = unit.contract.initialization?.find(
		(item) => item.name === `${name.split('.')[0]}.constructor`
	);
	const setup = initialization?.inputs ?? [];
	const cliRegistration = unit.kind === 'command' && inputs.some(({ type }) => type === 'Command');
	const inputGap = cliRegistration
		? undefined
		: inputIssue([...setup, ...inputs], providerSymbols(unit, catalog));
	const common = targetIssue(unit, name) ?? inputGap;
	const output =
		outputs.some(({ type }) => type !== 'never') || (!outputs.length && !errors.length);
	const rows = output ? [{ case: name, gap: common ?? outputIssue(outputs) }] : [];
	for (const error of errors)
		rows.push({ case: `${name} throws ${error.name}`, gap: common ?? errorIssue(error) });
	return rows;
}

function providerSymbols(unit: ComponentManifest, catalog: Map<string, CoverageEntry>) {
	return new Set(
		unit.dependencies.flatMap(({ unit }) => {
			const provider = catalog.get(unit)?.manifest;
			return provider?.contract.operations?.length ? provider.owns.symbols : [];
		})
	);
}

function targetIssue(unit: ComponentManifest, name: string) {
	return unit.owns.symbols.includes(name.split('.')[0]) &&
		unit.owns.source.some((path) => /\.(?:[cm]?ts|[cm]?js)$/.test(path))
		? undefined
		: 'no owned JS or TS target';
}

function inputIssue(items: ContractItem[], providerNames: Set<string>): string | undefined {
	for (const { type, required, examples, default: fallback } of items) {
		if (required === false || fallback !== undefined || providerNames.has(type)) continue;
		if (/=>|\b(?:Function|Snippet)\b/.test(type)) return 'callback or snippet behavior';
		if (specialType.test(type)) return 'non-JSON runtime input or fixture';
		if (!isLiteralType(type) && !examples?.length)
			return 'named input without a literal or declared injectable provider';
	}
	return undefined;
}

function outputIssue(items: ContractItem[]): string | undefined {
	if (items.length !== 1) return 'no single exact return value';
	const { type, examples, description = '' } = items[0];
	const inner = /^Promise<(.*)>$/.exec(type)?.[1] ?? type;
	if (specialType.test(inner) || /=>/.test(inner)) return 'non-JSON runtime return';
	if (
		/^(?:void|undefined)$/.test(inner) &&
		/\b(?:writes?|deletes?|updates?|persists?|commits?|closes?|emits?|signals?|records?)\b/i.test(
			description
		)
	)
		return 'effect or lifecycle needs an explicit transcript or state observation';
	if (!isLiteralType(inner) && !examples?.length && !/\bis\s+/.test(inner))
		return 'named output without a literal';
	return undefined;
}

function isLiteralType(type: string): boolean {
	let rest = type.trim();
	while (rest) {
		const next = literalType.exec(rest);
		if (!next) return false;
		rest = rest.slice(next[0].length).trim();
	}
	return true;
}

function errorIssue(error: ContractItem): string | undefined {
	if (!/^[\w$]*Error$|^\w+Failure$/.test(error.name)) return 'no exact error class';
	if (!/(?:message is |with message |[‘“"`][^‘“"`]+[’”"`])/.test(error.description ?? ''))
		return 'no exact error message';
	return undefined;
}

function componentRows(entry: CoverageEntry, scenarioOwners: Map<string, number>): CoverageRow[] {
	const { owns, contract } = entry.manifest;
	const states = entry.states.filter(
		(state) =>
			state.coverage === 'required' && (state.units || scenarioOwners.get(state.scenario) === 1)
	);
	const mountGap = owns.source.some((path) => path.endsWith('.svelte'))
		? visualMountIssue(contract.inputs)
		: 'no owned Svelte target';
	const rows = states.map((state) => ({
		case: `${state.scenario}/${state.id}`,
		gap:
			mountGap ??
			(browserOnly.test(`${state.id} ${state.title}`)
				? 'browser observation or action beyond text, role, value and click/type'
				: undefined)
	}));
	if (!rows.length && contract.outputs.length)
		rows.push({ case: 'declared render', gap: mountGap ?? renderIssue(entry) });
	rows.push(
		...contract.errors.map(({ name }) => ({
			case: `error:${name}`,
			gap: 'browser error or propagated snippet is outside current browser assertions'
		}))
	);
	return rows;
}

function visualMountIssue(items: ContractItem[]): string | undefined {
	const required = items.filter(
		({ required, default: fallback }) => required && fallback === undefined
	);
	if (required.some(({ type }) => /=>|\b(?:Function|Store|Workspace|Context)\b/.test(type)))
		return 'browser mount requires callbacks, stores or application context';
	return inputIssue(
		required.filter(({ type }) => type !== 'Snippet'),
		new Set()
	);
}

function renderIssue(entry: CoverageEntry): string | undefined {
	const description = entry.manifest.contract.outputs
		.map(({ description }) => description ?? '')
		.join(' ');
	if (
		/\batoms-svg-/.test(entry.id) ||
		!/\b(?:input|button|label|text|role|link|heading|checkbox|dialog|list|message|renders? the label)\b/i.test(
			description
		)
	)
		return 'render guarantee needs DOM structure, attributes or screenshot';
	return undefined;
}
