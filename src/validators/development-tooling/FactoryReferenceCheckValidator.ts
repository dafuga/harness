// @harness-uid u_srmhlkz2lx
import { ExpectedCliError } from '../../core/errors';
import type {
	FactoryReferenceCheckOptions,
	FactoryReferenceCheckValidatorResult
} from './FactoryReferenceCheckValidator.types';
import { compareFactoryReferences } from './factory-reference-check/compareReferences';
import { formatFactoryReferenceReport } from './factory-reference-check/formatReport';
import { loadDesignSpec } from './factory-reference-check/parseDesignSources';
import { scanRepoWiring } from './factory-reference-check/scanRepoWiring';

export class FactoryReferenceCheckValidator {
	validate(options: FactoryReferenceCheckOptions): FactoryReferenceCheckValidatorResult {
		const phase = options.phase ?? 'cli';
		const spec = loadDesignSpec(options);
		if (!spec.sources.length) {
			const empty: FactoryReferenceCheckValidatorResult = {
				valid: true,
				phase,
				checkedSources: [],
				checkedPages: [],
				checkedFactories: [],
				errors: [],
				warnings: [],
				findings: [],
				summary: ''
			};
			return { ...empty, summary: formatFactoryReferenceReport(empty) };
		}
		const repo = scanRepoWiring(options.root);
		const compared = compareFactoryReferences(spec, repo, options.target);
		const errors = compared.findings.filter((f) => f.severity === 'error');
		const warnings = compared.findings.filter((f) => f.severity === 'warning');
		const result: FactoryReferenceCheckValidatorResult = {
			valid: errors.length === 0,
			phase,
			checkedSources: spec.sources,
			checkedPages: compared.checkedPages,
			checkedFactories: compared.checkedFactories,
			errors,
			warnings,
			findings: compared.findings,
			summary: ''
		};
		return { ...result, summary: formatFactoryReferenceReport(result) };
	}

	assertValid(options: FactoryReferenceCheckOptions): FactoryReferenceCheckValidatorResult {
		const result = this.validate(options);
		if (!result.valid) {
			throw new ExpectedCliError(result.summary);
		}
		return result;
	}

	formatReport(result: FactoryReferenceCheckValidatorResult): string {
		return formatFactoryReferenceReport(result);
	}
}

export type {
	DeclaredComponentInfo,
	DeclaredFactoryRef,
	FactoryRefFinding,
	FactoryRefFindingCode,
	FactoryReferenceCheckOptions,
	FactoryReferenceCheckValidatorResult,
	PageDesignDeclaration,
	ParsedDesignSpec,
	RepoFactoryInfo,
	RepoWiringState
} from './FactoryReferenceCheckValidator.types';
