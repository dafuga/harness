// @harness-uid u_h2cj5iwl23
import { readFile, realpath } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { readContractCatalog } from '../../src/commands/development-tooling/contracts-command/readContractCatalog';
import { taskInputSchema } from '../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';
import type { PipelineScope } from './pipeline.types';

const exec = promisify(execFile);
const verificationSchema = z.record(
	z.string(),
	taskInputSchema.shape.verificationFiles.unwrap().min(1)
);

export async function loadVerificationFiles(
	root: string,
	scope: PipelineScope,
	file: string
): Promise<Record<string, string[]>> {
	const mapping = verificationSchema.parse(JSON.parse(await readFile(file, 'utf8')));
	const selected = new Set(scope.units.map(({ id }) => id));
	if (
		Object.keys(mapping).length !== selected.size ||
		Object.keys(mapping).some((id) => !selected.has(id))
	)
		throw new Error('Verification map must name each selected module exactly once.');
	const paths = Object.values(mapping).flat();
	if (new Set(paths).size !== paths.length)
		throw new Error('Verification files must be disjoint across the selected modules.');
	const { stdout } = await exec(
		'git',
		['--literal-pathspecs', 'ls-tree', '-r', '-z', scope.revision, '--', ...paths],
		{ cwd: root, maxBuffer: 8_000_000 }
	);
	const committed = new Set(
		stdout.split('\0').flatMap((row) => {
			const file = /^100(?:644|755) blob [a-f0-9]+\t(.+)$/.exec(row);
			return file ? [file[1]] : [];
		})
	);
	const missing = paths.find((path) => !committed.has(path));
	if (missing) throw new Error('Verification file is absent at the source commit: ' + missing);
	return mapping;
}

export async function loadScope(root: string, ids: string[]): Promise<PipelineScope> {
	const git = async (...argv: string[]) =>
		(await exec('git', argv, { cwd: root, maxBuffer: 256_000 })).stdout;
	const [revision, top, dirty] = await Promise.all([
		git('rev-parse', 'HEAD'),
		git('rev-parse', '--show-toplevel'),
		git('status', '--porcelain', '--untracked-files=all', '--', 'specification/units')
	]);
	if ((await realpath(top.trim())) !== (await realpath(root)))
		throw new Error('Run from the repository root.');
	if (dirty)
		throw new Error('Commit or restore pending unit manifests before running the pipeline.');
	const entries = await readContractCatalog(root, false);
	const registered = new Map(
		entries.filter(({ manifest }) => manifest.status === 'active').map((entry) => [entry.id, entry])
	);
	const units = ids.map((id) => requireUnit(registered, id));
	assertDisjoint(units);
	const dependencies = new Set(
		units.flatMap(({ manifest }) => manifest.dependencies.map(({ unit }) => unit))
	);
	const externals = Array.from(dependencies)
		.filter((id) => !ids.includes(id))
		.map((id) => {
			const { responsibility, manifest } = requireUnit(registered, id);
			return { id, responsibility, symbols: manifest.owns.symbols };
		});
	const sources: PipelineScope['sources'] = new Map();
	const head = revision.trim();
	for (const { id, manifest } of units) {
		const files: Record<string, string> = {};
		for (const path of manifest.owns.source) files[path] = await git('show', head + ':' + path);
		sources.set(id, files);
	}
	return { revision: head, units, externals, sources };
}

function requireUnit(registered: Map<string, ContractEntry>, id: string): ContractEntry {
	const entry = registered.get(id);
	if (!entry) throw new Error('Unknown or inactive unit: ' + id);
	return entry;
}

function assertDisjoint(units: ContractEntry[]): void {
	const owners = new Map<string, string>();
	for (const { id, manifest } of units) {
		if (!manifest.owns.source.length) throw new Error('Unit has no owned source: ' + id);
		for (const path of manifest.owns.source) {
			const owner = owners.get(path);
			if (owner) throw new Error(`Overlapping ownership of ${path}: ${owner} and ${id}`);
			owners.set(path, id);
		}
	}
}
