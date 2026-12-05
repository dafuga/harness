// @harness-uid u_4genzo4imy
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { readContractCatalog } from '../../src/commands/development-tooling/contracts-command/readContractCatalog';
import type { ComponentManifest } from '../../src/core/development-tooling/unitTypes.types';
import { providersFor } from './bindProviders';
import type {
	BoundCase,
	BoundModule,
	BrowserCase,
	CallCase,
	Suite,
	TestCase
} from './caseSchema.types';

export async function bindCases(root: string, suite: Suite): Promise<BoundModule[]> {
	const catalog = new Map(
		(await readContractCatalog(root, false)).map(({ id, manifest }) => [id, manifest])
	);
	if (new Set(suite.modules.map(({ unit }) => unit)).size !== suite.modules.length)
		throw new Error('Duplicate unit in case suite.');
	const repo = await realpath(root);
	return Promise.all(
		suite.modules.map(async (module) => {
			const manifest = catalog.get(module.unit);
			if (manifest?.status !== 'active') throw new Error(`Unknown active unit: ${module.unit}`);
			if (new Set(module.cases.map(({ id }) => id)).size !== module.cases.length)
				throw new Error(`Duplicate case in ${module.unit}.`);
			const cases = await Promise.all(
				module.cases.map(async (test) => {
					try {
						return await bindCase(repo, manifest, test, { catalog, fixtures: suite.fixtures });
					} catch (error) {
						throw new Error(`${module.unit}/${test.id}: ${String(error)}`);
					}
				})
			);
			return { unit: module.unit, cases };
		})
	);
}

async function bindCase(
	root: string,
	unit: ComponentManifest,
	test: TestCase,
	context: { catalog: Map<string, ComponentManifest>; fixtures: Suite['fixtures'] }
): Promise<BoundCase> {
	const source = await ownedSource(root, unit, test.target.source);
	if (test.kind === 'browser') return bindBrowser(unit, test, source, context.fixtures);
	const target = { ...test.target, source };
	const operation = test.target.method
		? `${test.target.export}.${test.target.method}`
		: test.target.export;
	if (!unit.contract.operations?.some(({ name }) => name === operation))
		throw new Error(`${operation} is not a declared operation.`);
	if (!unit.owns.symbols.includes(test.target.export))
		throw new Error(`${test.target.export} is not an owned export.`);
	const access = test.kind === 'call' ? test.target.access : undefined;
	if (access && !test.target.method)
		throw new Error('A getter or static target requires a member name.');
	if ((Boolean(test.target.method) && access !== 'static') !== Boolean(test.construct))
		throw new Error('Only instance members require explicit constructor arguments.');
	const providers = providersFor(unit, test.fakes, context.catalog);
	if (test.kind === 'cli') return { ...test, target, providers };
	const input = fixtureInput(test.input, context.fixtures);
	if (!input || !('args' in input)) throw new Error('Call fixture must supply args.');
	if (access === 'get' && input.args.length > 0)
		throw new Error('Getter targets accept no arguments.');
	const { input: _input, ...call } = test;
	return {
		...call,
		args: input.args,
		target,
		expect: await bindError(root, unit, test.expect),
		providers
	};
}

function bindBrowser(
	unit: ComponentManifest,
	test: BrowserCase,
	source: string,
	fixtures: Suite['fixtures']
) {
	const { input, ...browser } = test;
	const props = fixtureInput(input, fixtures);
	if (unit.kind !== 'component' || !source.endsWith('.svelte') || test.target.export !== 'default')
		throw new Error('Browser targets require an owned Svelte component default export.');
	if (!props || !('props' in props)) throw new Error('Browser fixture must supply props.');
	return { ...browser, target: { ...browser.target, source }, props: props.props };
}

function fixtureInput(
	input: CallCase['input'] | BrowserCase['input'],
	fixtures: Suite['fixtures']
) {
	return 'fixture' in input && Object.hasOwn(fixtures, input.fixture)
		? fixtures[input.fixture]
		: input;
}

async function bindError(root: string, unit: ComponentManifest, expect: CallCase['expect']) {
	if (!('throws' in expect) || !expect.throws.source) return expect;
	return {
		throws: { ...expect.throws, source: await ownedSource(root, unit, expect.throws.source) }
	};
}

async function ownedSource(root: string, unit: ComponentManifest, path: string): Promise<string> {
	if (!unit.owns.source.includes(path)) throw new Error(`Source is outside the unit: ${path}`);
	const source = await realpath(resolve(root, path));
	const fromRoot = relative(root, source);
	if (isAbsolute(fromRoot) || /^\.\.(?:[/\\]|$)/.test(fromRoot) || fromRoot !== path)
		throw new Error(`Source is not a canonical workspace file: ${path}`);
	return source;
}
