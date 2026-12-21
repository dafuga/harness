// @harness-uid u_kw7hf3onif
import type { Command } from 'commander';
import { FactoryReferenceCheckValidator } from '../../../validators/development-tooling/FactoryReferenceCheckValidator';
import type { FactoryReferenceCheckValidatorResult } from '../../../validators/development-tooling/FactoryReferenceCheckValidator.types';
import type { BuildOptions } from '../build-command/buildStages.types';

const validator = new FactoryReferenceCheckValidator();

export interface CheckFactoriesCliOptions {
	prototype?: string;
	manifest?: string;
	design?: string[];
	page?: string;
	json?: boolean;
}

/** Runs factory-reference verification for `harness plan` and start/end of `harness build`. */
export function checkUiFactoryReferences(
	phase: 'plan' | 'build-start' | 'build-end',
	name: string,
	options: BuildOptions,
	supplied: Record<string, unknown>
): FactoryReferenceCheckValidatorResult {
	const rawProto = supplied.prototype ?? supplied.prototypePath;
	const prototypePath = typeof rawProto === 'string' ? rawProto : undefined;
	const manifestPath = options.manifest;
	const result = validator.assertValid({
		root: process.cwd(),
		phase,
		target: name,
		prototypePath,
		manifestPath
	});
	if (result.warnings.length && !options.json) {
		console.warn(validator.formatReport(result));
	}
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
		.action((options: CheckFactoriesCliOptions) => {
			const result = validator.validate({
				root: process.cwd(),
				phase: phase === 'plan' ? 'plan' : 'build-start',
				target: options.page,
				prototypePath: options.prototype,
				manifestPath: options.manifest,
				designPaths: options.design
			});
			if (!result.valid) process.exitCode = 1;
			if (options.json) {
				console.log(JSON.stringify(result, null, 2));
				return;
			}
			console.log(validator.formatReport(result));
		});
}
