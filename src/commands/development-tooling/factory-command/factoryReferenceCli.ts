// @harness-uid u_kw7hf3onif
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Command } from 'commander';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildOptions } from '../build-command/buildStages.types';
import { builtinFactoryRoot } from './factoryRunLoad';
import { runFactory } from './factoryRunRunner';
import { collectDesignSourcesSnapshot, collectRepoSnapshot } from './factoryReferenceSnapshot';
import { withModuleLines } from './factoryModuleLineCheck';

export interface FactoryRefFinding {
	code: string;
	severity: 'error' | 'warning';
	factory?: string;
	page?: string;
	component?: string;
	source?: string;
	message: string;
}

export interface FactoryReferenceCheckResult {
	valid: boolean;
	phase: 'plan' | 'build-start' | 'build-end' | 'cli';
	checkedSources: string[];
	checkedPages: string[];
	checkedFactories: string[];
	errors: FactoryRefFinding[];
	warnings: FactoryRefFinding[];
	findings: FactoryRefFinding[];
	summary: string;
}

export interface FactoryReferenceCheckInput {
	root: string;
	phase?: 'plan' | 'build-start' | 'build-end' | 'cli';
	target?: string;
	prototypePath?: string;
	manifestPath?: string;
	designPaths?: string[];
}

export interface CheckFactoriesCliOptions {
	prototype?: string;
	manifest?: string;
	design?: string[];
	page?: string;
	json?: boolean;
}

function emptyResult(phase: FactoryReferenceCheckResult['phase']): FactoryReferenceCheckResult {
	const summary = `Factory reference check (${phase}): PASSED — 0 error(s), 0 warning(s)`;
	return {
		valid: true,
		phase,
		checkedSources: [],
		checkedPages: [],
		checkedFactories: [],
		errors: [],
		warnings: [],
		findings: [],
		summary
	};
}

function toCheckResult(
	bag: Record<string, unknown>,
	phase: FactoryReferenceCheckResult['phase'],
	checkedSources: string[]
): FactoryReferenceCheckResult {
	const list = <T>(key: string): T[] => (Array.isArray(bag[key]) ? (bag[key] as T[]) : []);
	return {
		valid: Boolean(bag.valid),
		phase,
		checkedSources,
		checkedPages: list<string>('checked-pages'),
		checkedFactories: list<string>('checked-factories'),
		errors: list<FactoryRefFinding>('errors'),
		warnings: list<FactoryRefFinding>('warnings'),
		findings: list<FactoryRefFinding>('findings'),
		summary: typeof bag.summary === 'string' ? bag.summary : ''
	};
}

function sourceNames(designSources: ReturnType<typeof collectDesignSourcesSnapshot>): string[] {
	return [
		...designSources.prototypeFiles.map((f) => f.source),
		...(designSources.hubContracts ? [designSources.hubContracts.source] : []),
		...designSources.designSheets.map((f) => f.source)
	];
}

/** Design references, plus the order of shared modules in the Hub's factories. */
export async function runFactoryReferenceCheck(
	options: FactoryReferenceCheckInput
): Promise<FactoryReferenceCheckResult> {
	return withModuleLines(options.root, await runDesignReferenceCheck(options));
}

/** Runs the built FactoryReferenceCheckFactory in pure mock mode on disk snapshots. */
async function runDesignReferenceCheck(
	options: FactoryReferenceCheckInput
): Promise<FactoryReferenceCheckResult> {
	const phase = options.phase ?? 'cli';
	const designSources = collectDesignSourcesSnapshot(options);
	const checkedSources = sourceNames(designSources);
	if (!checkedSources.length) return emptyResult(phase);
	const repoSnapshot = collectRepoSnapshot(options.root);
	const outDir = mkdtempSync(join(tmpdir(), 'harness-factory-ref-check-'));
	const bag: Record<string, unknown> = {};
	try {
		const receipt = await runFactory('FactoryReferenceCheckFactory', {
			root: builtinFactoryRoot(),
			outDir,
			flow: 'check-factory-references',
			mock: true,
			inputs: {
				'design-sources': designSources,
				'repo-snapshot': repoSnapshot,
				target: options.target ?? '',
				phase,
				'checked-sources': checkedSources
			},
			onStepOutput: (_stepId, stepOutputs) => {
				Object.assign(bag, stepOutputs);
			}
		});
		if (receipt.status === 'failed') {
			throw new ExpectedCliError(
				`FactoryReferenceCheckFactory failed at ${receipt.stoppedAt ?? 'unknown'}.`
			);
		}
		return toCheckResult(bag, phase, checkedSources);
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
}

/** Runs factory-reference verification for `harness plan` and start/end of `harness build`. */
export async function checkUiFactoryReferences(
	phase: 'plan' | 'build-start' | 'build-end',
	name: string,
	options: BuildOptions,
	supplied: Record<string, unknown>
): Promise<FactoryReferenceCheckResult> {
	const rawProto = supplied.prototype ?? supplied.prototypePath;
	const prototypePath = typeof rawProto === 'string' ? rawProto : undefined;
	const result = await runFactoryReferenceCheck({
		root: process.cwd(),
		phase,
		target: name,
		prototypePath,
		manifestPath: options.manifest
	});
	if (!result.valid) throw new ExpectedCliError(result.summary);
	if (result.warnings.length && !options.json) console.warn(result.summary);
	return result;
}

function collectDesign(value: string, prev: string[] = []): string[] {
	return [...prev, value];
}

/** Registers `check-factories` on `harness plan` or `harness build`. */
export function registerFactoryReferenceCheck(command: Command, phase: 'plan' | 'build'): void {
	command
		.command('check-factories')
		.description(
			'Check that factories referenced in designs and prototypes exist and are wired correctly.'
		)
		.option('--prototype <path>', 'Prototype HTML file, prototype.json bundle, or folder.')
		.option('--manifest <path>', 'Design manifest JSON file.')
		.option('--design <path>', 'Additional design sheet path (repeatable).', collectDesign, [])
		.option('--page <name>', 'Check a single page instead of all pages.')
		.option('--json', 'Print full check result as JSON.')
		.action(async (options: CheckFactoriesCliOptions) => {
			const result = await runFactoryReferenceCheck({
				root: process.cwd(),
				phase: phase === 'plan' ? 'plan' : 'build-start',
				target: options.page,
				prototypePath: options.prototype,
				manifestPath: options.manifest,
				designPaths: options.design
			});
			if (!result.valid) process.exitCode = 1;
			console.log(options.json ? JSON.stringify(result, null, 2) : result.summary);
		});
}
