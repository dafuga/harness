import type { FactoryCallFactoryRequest, FactoryRunOptions } from './factoryRun.types';
import type { FactoryRunConfig } from './factoryRunRunner.types';
import { collectDesignSourcesSnapshot, collectRepoSnapshot } from './factoryReferenceSnapshot';

function pickString(...values: unknown[]): string | undefined {
	return values.find((v): v is string => typeof v === 'string');
}

function collectSourceNames(ds: Record<string, unknown>): string[] {
	const list = (key: string) =>
		Array.isArray(ds[key])
			? (ds[key] as Array<{ source?: string }>).map((f) => f.source ?? '')
			: [];
	const hub = ds.hubContracts as { source?: string } | undefined;
	return [...list('prototypeFiles'), ...(hub?.source ? [hub.source] : []), ...list('designSheets')];
}

export function referenceCheckInputs(
	cfg: FactoryRunConfig,
	options: FactoryRunOptions,
	request: FactoryCallFactoryRequest
): Record<string, unknown> {
	const projectRoot = options.uiProjectRoot ?? cfg.root;
	const prototypePath = pickString(request.inputs.prototype, request.inputs.prototypePath);
	const manifestPath = pickString(request.inputs.manifestPath, request.inputs.manifest);
	const designSources = (request.inputs['design-sources'] ??
		collectDesignSourcesSnapshot({ root: projectRoot, prototypePath, manifestPath })) as Record<
		string,
		unknown
	>;
	const target =
		pickString(request.inputs.target, request.inputs['target name'], request.inputs.name) ?? '';
	return {
		'design-sources': designSources,
		'repo-snapshot': request.inputs['repo-snapshot'] ?? collectRepoSnapshot(projectRoot),
		target,
		phase: pickString(request.inputs.phase) ?? 'cli',
		'checked-sources': collectSourceNames(designSources)
	};
}

export function buildSubFactoryInputs(
	mode: 'mock' | 'live',
	parentName: string,
	request: FactoryCallFactoryRequest
): Record<string, unknown> {
	if (request.factory !== 'TestFactory') return { ...request.inputs, mode };
	const sampleInput =
		request.inputs.sampleInput && typeof request.inputs.sampleInput === 'object'
			? { content: 'ok', ...(request.inputs.sampleInput as Record<string, unknown>) }
			: { content: 'ok', item: parentName, environment: mode };
	return {
		...request.inputs,
		targetType: request.inputs.targetType ?? 'factory',
		targetPath: request.inputs.targetPath ?? `designs/factories/${parentName}/factory.json`,
		sampleInput,
		mode,
		budgetUsd: mode === 'live' ? (request.budgetUsd ?? 0.5) : 0
	};
}
