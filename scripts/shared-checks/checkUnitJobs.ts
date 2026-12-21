import { runSourceFixture, sourceFixture } from './checkUnitFactoryFixtures';
import { interactions } from './checkUnitRegistry';
import { affected, vitestJobs } from './checkUnitGraph';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { declaredContract } from '../../src/workflows/development-tooling/load-units/unit-index-service/deriveContract';
import { scanExports } from '../../src/utils/development-tooling/scanExports';
import { replayJudgeBuiltFactory } from '../../src/commands/development-tooling/factory-command/factoryBuildReplayJudge';
import { hubUnits } from './checkHubUnits';
import { checkGit } from './checkGit';
import { gateReplay } from './checkUnvaluedSteps';
import type { UnitJob, Shot } from './checkUnitProtocol.types';
import type { HubUnit } from './checkUnits.types';
import home from '../../specification/scenarios/hub-home.json' with { type: 'json' };
import design from '../../packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };

export function screenshots(unit: HubUnit): Shot[] {
	const { id, kind, name, pages } = unit;
	if (name === 'AppShell') return [];
	if (kind === 'factory' || name === 'LabelOverlayToggle') return [];
	const info = Object.values(design.contracts).find((item) => item.id === name);
	const states = new Set<string>([
		'default',
		'empty',
		'loading',
		'unavailable',
		...(info?.contract.states ?? []),
		...(interactions[name] ?? [])
	]);
	if (kind === 'page' && ['home', 'tasks'].includes(pages[0]!))
		for (const state of home.states) states.add(state.id);
	const cases = [...states].flatMap((state) =>
		(['phone', 'desktop'] as const).map(
			(viewport): Shot => ({
				id: [id, state, viewport].join('-'),
				kind,
				part: name,
				route: pages[0] ?? '',
				state,
				viewport
			})
		)
	);
	if (kind !== 'page') return cases;
	return cases.flatMap((shot) => {
		const state = shot.route + '-' + shot.state;
		const layout: Shot = {
			...shot,
			kind: 'component',
			part: 'AppShell',
			state,
			id: 'component-AppShell-' + state + '-' + shot.viewport
		};
		return [layout, shot];
	});
}
export function hasBuiltFactoryReplay(root: string, name: string): boolean {
	const planPath = join(root, 'output', 'build-plans', 'factories', name, 'plan.json');
	const stepsDir = join(root, 'output', 'built-factories', name, 'steps');
	if (!existsSync(planPath) || !existsSync(stepsDir)) return false;
	const plan = JSON.parse(readFileSync(planPath, 'utf8')) as { parts?: { stepId?: string }[] };
	if (!Array.isArray(plan.parts) || !plan.parts.length) return false;
	// Require at least one matching built step so replaced plans skip replay while partial deletes fail.
	return plan.parts.some(
		(part) =>
			typeof part?.stepId === 'string' &&
			existsSync(join(stepsDir, part.stepId, part.stepId + '.ts'))
	);
}
export function unitJobs(root: string, changed?: string[], includeTests = false): UnitJob[] {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0');
	const jobs: UnitJob[] = [];
	const units = hubUnits(root, paths);
	attachFixtureSources(units);
	for (const unit of units) {
		const files = [...unit.paths];
		if (unit.kind === 'page') {
			for (const child of units) {
				if (child.name === 'AppShell') files.push(...child.paths);
				if (child.kind === 'factory' && child.pages.includes(unit.pages[0]!))
					files.push(...child.paths);
			}
		}
		if (unit.kind === 'factory') {
			jobs.push({ id: unit.id, files, factory: unit.name });
		} else for (const shot of screenshots(unit)) jobs.push({ id: shot.id, shot, files });
	}
	addModules(root, jobs);
	if (new Set(jobs.map((job) => job.id)).size !== jobs.length) throw Error('Duplicate test unit');
	return changed
		? affected(root, jobs, changed)
		: includeTests
			? jobs.concat(vitestJobs(paths))
			: jobs;
}
function shape(fields: { name: string; type: string; required?: boolean }[]) {
	return fields.map(({ name, type, required }) => ({ name, type, required }));
}
function forwardsExports(root: string, path: string) {
	const file = join(root, path);
	const code = readFileSync(file, 'utf8');
	const refs = Array.from(
		code.matchAll(/^(?:export\s+\*\s+from\s+|\/\/\/\s*<reference path=)['"](\.[^'"]+)['"]/gm)
	);
	return (
		refs.length > 0 &&
		refs.every(([, ref]) => {
			const target = join(dirname(file), ref!);
			return ['.ts', '.d.ts', '/index.ts', ...(target.endsWith('.ts') ? [''] : [])].some((ext) =>
				existsSync(target + ext)
			);
		})
	);
}
export function verifyContract(root: string, file: string) {
	const spec = JSON.parse(readFileSync(join(root, file), 'utf8'));
	const symbols = spec.owns.source.flatMap(
		(path: string) => scanExports(readFileSync(join(root, path), 'utf8')).symbols
	) as ReturnType<typeof scanExports>['symbols'];
	const declarationOnly =
		spec.owns.source.length > 0 && spec.owns.source.every((path: string) => path.endsWith('.d.ts'));
	const derived = {
		origin: 'derived' as const,
		inputs: symbols.flatMap((s) => s.inputs),
		outputs: symbols
			.filter((s) => s.output !== undefined && !s.name.endsWith('.constructor'))
			.map((s) => ({ name: s.name, type: s.output ?? 'unknown' })),
		errors: []
	};
	const expected =
		spec.contract.origin === 'declared' ? declaredContract(spec.contract, derived) : derived;
	if (
		(!symbols.length &&
			!declarationOnly &&
			(spec.owns.symbols?.length ||
				!spec.owns.source.length ||
				!spec.owns.source.every((path: string) => forwardsExports(root, path)))) ||
		!isDeepStrictEqual(shape(expected.inputs), shape(spec.contract.inputs)) ||
		!isDeepStrictEqual(shape(expected.outputs), shape(spec.contract.outputs))
	)
		throw Error('Module inputs or outputs differ from ' + spec.id);
}
export async function runContract(root: string, job: UnitJob) {
	if (job.module) return verifyContract(root, job.module);
	if (!job.factory) throw Error('Expected factory or module');
	if (!hasBuiltFactoryReplay(root, job.factory)) return runSourceFixture(job.factory);
	const replay = await replayJudgeBuiltFactory(job.factory, { root });
	const { blocking, unvalued } = gateReplay(job.factory, replay.parts);
	if (unvalued)
		console.log(`${job.factory}: ${unvalued} steps with no expected values yet (not passed)`);
	if (blocking.length)
		throw Error('Mock replay failed ' + job.factory + ': ' + blocking.join(', '));
}

function addModules(root: string, jobs: UnitJob[]) {
	for (const file of readdirSync(join(root, 'specification/units')).sort()) {
		if (!/(?:^|\.)module\./.test(file) || !file.endsWith('.json')) continue;
		const spec = 'specification/units/' + file;
		const data = JSON.parse(readFileSync(join(root, spec), 'utf8'));
		if (data.kind === 'module')
			jobs.push({ id: data.id, module: spec, files: [spec, ...data.owns.source] });
	}
}

function attachFixtureSources(units: HubUnit[]) {
	for (const unit of units) {
		const fixture = unit.kind === 'factory' && sourceFixture(unit.name);
		if (fixture && !unit.paths.includes(fixture[0])) unit.paths.push(fixture[0]);
	}
}
