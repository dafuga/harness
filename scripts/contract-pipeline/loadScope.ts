// @harness-uid u_h2cj5iwl23
import { realpath } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readContractCatalog } from '../../src/commands/development-tooling/contracts-command/readContractCatalog';
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';
import type { PipelineScope } from './pipeline.types';

const exec = promisify(execFile);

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
