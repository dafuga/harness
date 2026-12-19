// @harness-uid u_4genzo4imy
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { readContractCatalog } from '../../src/commands/development-tooling/contracts-command/readContractCatalog';
import type { ComponentManifest } from '../../src/core/development-tooling/unitTypes.types';
import { providersFor } from './bindProviders';
import type { BoundCase, BoundModule, CallCase, Suite, TestCase } from './caseSchema.types';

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
	const target = await bindTarget(root, unit, test.target, Boolean(test.construct));
	const providers = providersFor(unit, test.fakes, context.catalog);
	if (test.kind === 'cli') return { ...test, target, providers };
	if (test.kind === 'transition') {
		const expect =
			'throws' in test.expect
				? {
						...test.expect,
						throws: (await bindError(root, unit, { throws: test.expect.throws })).throws
					}
				: test.expect;
		return { ...test, target, expect, providers };
	}
	if (test.kind === 'flow-replay') {
		const steps = await Promise.all(
			test.steps.map(async (step) => ({
				...step,
				...(step.target
					? { target: await bindTarget(root, unit, step.target, Boolean(test.construct), true) }
					: {}),
				expect: await bindError(root, unit, step.expect)
			}))
		);
		return { ...test, target, steps, providers };
	}
	const input = fixtureInput(test.input, context.fixtures);
	if (!('args' in input)) throw new Error(`Unknown call fixture: ${input.fixture}.`);
	if (test.target.access === 'get' && input.args.length > 0)
		throw new Error('Getter targets accept no arguments.');
	const { input: _input, ...rest } = test;
	return {
		...rest,
		args: input.args,
		target,
		expect: await bindError(root, unit, test.expect),
		providers
	};
}

async function bindTarget<T extends TestCase['target']>(
	root: string,
	unit: ComponentManifest,
	raw: T,
	hasConstruct: boolean,
	allowInheritedConstruct = false
): Promise<T> {
	const source = await ownedSource(root, unit, raw.source);
	const operation = raw.method ? `${raw.export}.${raw.method}` : raw.export;
	if (!unit.contract.operations?.some(({ name }) => name === operation))
		throw new Error(`${operation} is not a declared operation.`);
	if (!unit.owns.symbols.includes(raw.export))
		throw new Error(`${raw.export} is not an owned export.`);
	const access = 'access' in raw ? raw.access : undefined;
	if (access && !raw.method) throw new Error('A getter or static target requires a member name.');
	if (!allowInheritedConstruct && (Boolean(raw.method) && access !== 'static') !== hasConstruct)
		throw new Error('Only instance members require explicit constructor arguments.');
	return { ...raw, source };
}

function fixtureInput(input: CallCase['input'], fixtures: Suite['fixtures']) {
	return 'fixture' in input && Object.hasOwn(fixtures, input.fixture)
		? fixtures[input.fixture]
		: input;
}

async function bindError<T extends CallCase['expect']>(
	root: string,
	unit: ComponentManifest,
	expect: T
): Promise<T> {
	if (!('throws' in expect) || !expect.throws.source) return expect;
	return {
		...expect,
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
