// @harness-uid u_h2cj5iwl23
import { generatedContractTest } from './contractAssertionCases';
import { appendFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModuleTaskInput } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { taskInputSchema } from '../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import type {
	Draft,
	ModuleMap,
	PipelineOptions,
	PipelineScope,
	PlannedModule,
	PublishedShapes
} from './pipeline.types';

export async function beginArtifacts(options: PipelineOptions, scope: PipelineScope) {
	const { out, feature, item, verificationFiles } = options;
	await mkdir(out, { mode: 0o700 });
	await mkdir(join(out, 'drafts'), { mode: 0o700 });
	await saveJson(join(out, 'feature.json'), feature);
	await saveJson(join(out, 'run.json'), {
		item,
		sourceCommit: scope.revision,
		fromScratch: scope.fromScratch === true,
		verificationFiles,
		units: scope.units.map(({ id }) => id)
	});
}

export function saveDraft(out: string, id: string, round: number, draft: Draft): Promise<void> {
	return saveJson(join(out, 'drafts', `${round}.${id}.json`), draft);
}

export function saveShapes(out: string, round: number, shapes: PublishedShapes): Promise<void> {
	return saveJson(join(out, `connections.${round}.json`), Object.fromEntries(shapes));
}

export function saveMap(out: string, map: ModuleMap, scope: PipelineScope): Promise<void> {
	return saveJson(join(out, 'module-map.json'), {
		sourceCommit: scope.revision,
		modules: map.modules.map((unit) => ({
			...unit,
			files: Object.keys(scope.sources.get(unit.id) ?? {})
		})),
		externals: scope.externals
	});
}

export function appendEvent(out: string, event: object): void {
	appendFileSync(join(out, 'events.ndjson'), JSON.stringify(event) + '\n', { mode: 0o600 });
}

export async function publishTasks(
	options: PipelineOptions,
	modules: PlannedModule[],
	drafts: Draft[]
): Promise<void> {
	const { out } = options;
	const staged = join(out, '.reviewed-tasks');
	await mkdir(staged, { mode: 0o700 });
	for (const [index, unit] of modules.entries()) {
		const task = lockedTask(unit, drafts[index], options, index);
		await saveJson(join(staged, task.id + '.json'), task);
	}
	await rename(staged, join(out, 'tasks'));
}

export function lockedTask(
	unit: PlannedModule,
	draft: Draft,
	options: PipelineOptions,
	index: number
): ModuleTaskInput {
	const { feature, verificationFiles, verificationCommand } = options;
	const tests = verificationFiles?.[unit.id];
	const argv =
		tests &&
		verificationCommand?.flatMap((arg) =>
			arg === '{tests}' ? tests.map((path) => './' + path) : [arg]
		);
	return taskInputSchema.parse({
		id: `${feature.id}.${index + 1}`,
		feature: feature.id,
		title: 'Implement ' + unit.id,
		module: unit.id,
		moduleGoal: unit.responsibility,
		verificationFiles: tests,
		check: argv ? { argv } : undefined,
		wantedContract: draft.contract,
		instructions: implementationInstructions(unit, draft),
		model: 'claude-haiku-5-5',
		provider: 'claude',
		intelligence: tests && generatedContractTest(tests) ? 'low' : 'medium'
	});
}

function implementationInstructions(unit: PlannedModule, draft: Draft) {
	const { provides, uses, states, rules, exampleTests } = draft;
	return [
		'Implement the locked wanted contract within the files owned by this module.',
		JSON.stringify({
			behavior: draft.behavior,
			dependencies: unit.dependencies.map(({ owner, interface: binding }) => [owner, binding]),
			provides,
			uses,
			states,
			rules,
			exampleTests
		})
	].join('\n');
}

async function saveJson(path: string, data: object): Promise<void> {
	await writeFile(path, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
}
