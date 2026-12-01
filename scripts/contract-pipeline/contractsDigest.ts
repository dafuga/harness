// @harness-uid u_h2cj5iwl23
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { encode } from 'gpt-tokenizer';
import {
	batchContractHash,
	loadBatchRun,
	loadLatestConnections,
	loadLatestDrafts,
	loadStoredMap,
	type LoadedDraft,
	type StoredModuleMap
} from './batchState';
import type { Draft, Shape } from './pipeline.types';

export interface ContractsDigestResult {
	text: string;
	tokenCount: number;
	moduleCount: number;
	mappingCount: number;
	sourceCommit: string;
	batchHash: string;
	contractHashes: Record<string, string>;
	draftPaths: Record<string, string>;
}

const OPUS_CONTEXT_TOKENS = 200_000;

export async function buildContractsDigest(
	directory: string,
	selectedUnits?: readonly string[]
): Promise<ContractsDigestResult> {
	const out = resolve(directory);
	const run = await loadBatchRun(out);
	const unitIds = selectedUnits?.length ? [...selectedUnits] : [...run.units];
	const unknown = unitIds.filter((id) => !run.units.includes(id));
	if (unknown.length) throw new Error('Unknown unit IDs for batch: ' + unknown.join(', '));
	const [map, connections, drafts] = await Promise.all([
		loadStoredMap(out),
		loadLatestConnections(out),
		loadLatestDrafts(out, unitIds)
	]);
	const mappings = renderMappings(unitIds, map, connections, drafts);
	const externalByMod = externalDepsByModule(unitIds, map);
	const modules = unitIds.map((id) => renderModule(drafts.get(id)!, externalByMod.get(id) ?? []));
	const header = `BATCH modules=${unitIds.length} commit=${run.sourceCommit.slice(0, 10)} mappings=${mappings.length}`;
	const sections = [header];
	if (mappings.length) sections.push('MAPPINGS\n' + mappings.join('\n'));
	sections.push('MODULES\n' + modules.join('\n\n'));
	const text = sections.join('\n\n');
	const contractHashes: Record<string, string> = {};
	const draftPaths: Record<string, string> = {};
	for (const id of unitIds) {
		const loaded = drafts.get(id)!;
		contractHashes[id] = loaded.hash;
		draftPaths[id] = loaded.path;
	}
	return {
		text,
		tokenCount: encode(text).length,
		moduleCount: unitIds.length,
		mappingCount: mappings.length,
		sourceCommit: run.sourceCommit,
		batchHash: batchContractHash(contractHashes),
		contractHashes,
		draftPaths
	};
}

function renderMappings(
	unitIds: readonly string[],
	map: StoredModuleMap,
	connections: Record<string, Shape[]>,
	drafts: Map<string, LoadedDraft>
): string[] {
	const selected = new Set(unitIds);
	const lines: string[] = [];
	const seen = new Set<string>();
	for (const mod of map.modules) {
		if (!selected.has(mod.id)) continue;
		for (const dep of mod.dependencies) {
			if (!selected.has(dep.owner)) continue;
			const edgeKey = `${mod.id}->${dep.owner}.${dep.interface}`;
			const dup = seen.has(edgeKey) ? ' [DUPLICATE]' : '';
			seen.add(edgeKey);
			const shape = findShape(dep.owner, dep.interface, connections, drafts);
			const mismatch = shapeMismatchTag(drafts.get(mod.id)?.draft, dep.owner, dep.interface, shape);
			const status = shape ? '' : ' [MISSING SHAPE]';
			lines.push(`- ${mod.id} -> ${dep.owner}.${dep.interface}${status}${mismatch}${dup}`);
		}
	}
	return lines;
}

function externalDepsByModule(
	unitIds: readonly string[],
	map: StoredModuleMap
): Map<string, string[]> {
	const selected = new Set(unitIds);
	const result = new Map<string, string[]>();
	for (const mod of map.modules) {
		if (!selected.has(mod.id)) continue;
		const ext = mod.dependencies
			.filter((dep) => !selected.has(dep.owner))
			.map((dep) => `${dep.owner}.${dep.interface}`);
		if (ext.length) result.set(mod.id, ext);
	}
	return result;
}

function shapeMismatchTag(
	consumer: Draft | undefined,
	owner: string,
	name: string,
	published: Shape | undefined
): string {
	if (!consumer || !published) return '';
	const used = consumer.uses.find((u) => u.owner === owner && u.shape.name === name)?.shape;
	if (!used) return ' [UNUSED IN DRAFT]';
	return formatShape(used) === formatShape(published)
		? ''
		: ` [SHAPE MISMATCH vs ${formatShape(used)}]`;
}

function findShape(
	owner: string,
	name: string,
	connections: Record<string, Shape[]>,
	drafts: Map<string, LoadedDraft>
): Shape | undefined {
	const published = connections[owner]?.find((shape) => shape.name === name);
	if (published) return published;
	return drafts.get(owner)?.draft.provides.find((shape) => shape.name === name);
}

function renderModule(loaded: LoadedDraft, externalDeps: string[]): string {
	const { id, draft } = loaded;
	const lines = [`## ${id}`, `purpose: ${oneLine(draft.contract.responsibility, 180)}`];
	const ioLine = formatIo(draft);
	if (ioLine) lines.push(ioLine);
	if (draft.provides.length) lines.push('provides: ' + draft.provides.map(formatShape).join('; '));
	if (draft.uses.length)
		lines.push('uses: ' + draft.uses.map((u) => `${u.owner}.${u.shape.name}`).join(', '));
	if (externalDeps.length) lines.push('ext: ' + externalDeps.join(', '));
	lines.push('rows:');
	for (const [index, row] of draft.exampleTests.entries()) {
		const rowId = row.caseId ?? `${row.state}#${index + 1}`;
		const lane = row.evidence?.lane ?? 'unspecified';
		const throwsTag = row.evidence?.throws ? ` [throws ${row.evidence.throws.className}]` : '';
		const summary = oneLine(`${row.title}: ${row.assert}`, 140);
		lines.push(`- ${rowId} [${lane}] ${summary}${throwsTag}`);
	}
	return lines.join('\n');
}

function formatIo(draft: Draft): string {
	const parts: string[] = [];
	if (draft.contract.inputs.length)
		parts.push(
			'in: ' + draft.contract.inputs.map((i) => `${i.name}:${oneLine(i.type, 40)}`).join(', ')
		);
	if (draft.contract.outputs.length)
		parts.push(
			'out: ' + draft.contract.outputs.map((o) => `${o.name}:${oneLine(o.type, 40)}`).join(', ')
		);
	if (draft.contract.errors.length)
		parts.push('err: ' + draft.contract.errors.map((e) => e.name).join(', '));
	return parts.join(' | ');
}

function formatShape(shape: Shape): string {
	const params = shape.parameters.map((p) => `${p.name}:${oneLine(p.type, 32)}`).join(', ');
	const events = shape.events.length ? ` events(${shape.events.map((e) => e.name).join(',')})` : '';
	return `${shape.name}(${params})->${oneLine(shape.returns, 40)}${events}`;
}

function oneLine(value: string, maxChars: number): string {
	const collapsed = value.replace(/\s+/g, ' ').trim();
	return collapsed.length <= maxChars ? collapsed : collapsed.slice(0, maxChars - 1) + '…';
}

export async function runContractsDigestCommand(
	argv: string[] = process.argv.slice(2)
): Promise<void> {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			units: { type: 'string' },
			json: { type: 'boolean' },
			help: { type: 'boolean' }
		}
	});
	const directory = positionals[0];
	if (values.help || !directory) {
		console.log(
			'Usage: bun scripts/contract-pipeline/contractsDigest.ts <pipeline-output> [--units id1,id2] [--json]'
		);
		return;
	}
	const units = values.units
		? values.units
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		: undefined;
	const digest = await buildContractsDigest(directory, units);
	if (values.json) {
		console.log(JSON.stringify(digest, null, 2));
		return;
	}
	console.log(digest.text);
	const pct = ((digest.tokenCount / OPUS_CONTEXT_TOKENS) * 100).toFixed(1);
	console.error(
		`\n[contracts-digest] modules=${digest.moduleCount} mappings=${digest.mappingCount} tokens=${digest.tokenCount} (${pct}% of 200k Opus context) batchHash=${digest.batchHash.slice(0, 12)}`
	);
}

if (import.meta.main) {
	void runContractsDigestCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Contracts digest failed.');
		process.exitCode = 1;
	});
}
