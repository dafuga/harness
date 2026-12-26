import { join, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { storedInventory } from './prototypeUiWiringInventory';
import { writeReferencePlanDocument } from '../../../planning-collaboration/design-command/prototypePlanArtifacts';
import type {
	LoadedWithBundle,
	ReferenceCropsManifest,
	PrototypeCropOptions,
	CaptureCollector
} from '../../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import { loadPageDesignFactories, writePrototypePageWiring } from './prototypeUiWiring';

export function writeWiredPlan(
	outDir: string,
	source: LoadedWithBundle,
	manifest: ReferenceCropsManifest,
	options: Pick<PrototypeCropOptions, 'root' | 'planName' | 'layoutFrom'> &
		Pick<CaptureCollector, 'controls'>
) {
	const target = options.planName ?? source.artifact;
	const pages = new Set(
		Object.values(manifest.crops)
			.filter((c) => c.kind === 'page')
			.map((c) => c.part)
	);
	for (const pageName of pages) {
		const root = options.root;
		if (!loadPageDesignFactories(root, pageName)) continue;
		const prior = options.layoutFrom && resolve(root, options.layoutFrom);
		const inventory = prior ? storedInventory(prior, pageName) : options.controls?.get(pageName);
		writePrototypePageWiring(outDir, { root, target, pageName, source, inventory });
	}
	return writeReferencePlanDocument(outDir, source, manifest, options.planName);
}

export function saveReferencePlan(
	outDir: string,
	source: LoadedWithBundle,
	manifest: ReferenceCropsManifest,
	options: PrototypeCropOptions & Pick<CaptureCollector, 'controls'>
) {
	const manifestPath = join(outDir, 'reference-crops.json');
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
	const planPath = writeWiredPlan(outDir, source, manifest, options);
	return { outDir, manifestPath, planPath, manifest };
}
