import { writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	computeManifestSha256,
	resolvePartReferenceCrops,
	sha256Hex
} from './prototypeReferenceCropsSchema';
import { VIEWPORT_DIMENSIONS } from './prototypeCaptureFlows';
import type {
	CaptureCollector,
	LoadedWithBundle,
	PrototypeCropOptions,
	ReferenceCropsManifest
} from './prototypeReferenceCrops.types';

function normalizeApproval(
	source: LoadedWithBundle,
	approval: PrototypeCropOptions['approval']
): PrototypeCropOptions['approval'] {
	if (approval.status !== 'approved') return { status: 'unapproved' };
	const approvedAt = approval.approvedAt ?? new Date().toISOString();
	const proofSha256 =
		approval.proofSha256 ??
		sha256Hex(
			JSON.stringify({
				artifact: source.artifact,
				version: source.version,
				sha256: source.sha256,
				approvedBy: approval.approvedBy,
				approvedAt,
				trackerItem: approval.trackerItem
			})
		);
	return {
		status: 'approved',
		...(approval.approvedBy ? { approvedBy: approval.approvedBy } : {}),
		approvedAt,
		...(approval.trackerItem ? { trackerItem: approval.trackerItem } : {}),
		proofSha256
	};
}

export function buildReferenceCropsManifest(
	source: LoadedWithBundle,
	options: PrototypeCropOptions,
	collector: CaptureCollector,
	fixedTime: string
): ReferenceCropsManifest {
	const unresolved = collector.missing.filter((item) => !collector.crops[item.id]);
	const body: Omit<ReferenceCropsManifest, 'manifestSha256'> = {
		schemaVersion: 1,
		generatedAt: new Date().toISOString(),
		prototype: {
			artifact: source.artifact,
			version: source.version,
			sha256: source.sha256,
			sourcePath: source.sourcePath,
			markerContract: source.kind === 'bundle' ? 'data-part' : 'data-part-or-data-m'
		},
		approval: normalizeApproval(source, options.approval),
		mockFixture: {
			source: options.mockFixtureSource ?? 'prototype-inline-seed',
			sha256: source.sha256,
			fixedTime,
			timezoneId: 'UTC',
			locale: 'en-US',
			theme: 'dark',
			designOnlyHidden: true
		},
		viewports: VIEWPORT_DIMENSIONS,
		crops: collector.crops,
		...(unresolved.length ? { missing: unresolved } : {})
	};
	return { ...body, manifestSha256: computeManifestSha256(body) };
}

const hubArtifact = 'Mkdmryjnj1QL6DHTYBZ91L';

// Pin Hub renderers with same-named adapters or no source before the first build.
const hubRenderers = new Set([
	'AppShell',
	'PageHeader',
	'ScopeSwitch',
	'TaskCard',
	'ItemCard',
	'Meter',
	'Picker'
]);

export function prototypeRendererPath(artifact: string, name: string) {
	if (artifact !== hubArtifact || !hubRenderers.has(name)) return undefined;
	return `packages/reports/src/components/projects-sessions/hub-home/${name}.svelte`;
}

function pageRenderer(artifact: string, name: string) {
	if (artifact === hubArtifact && name === 'ComputersPage')
		return {
			componentName: 'HubComputersPage',
			path: 'packages/hub/src/built/pages/HubComputersPage.svelte'
		};
	return { componentName: name };
}

function writePrototypeSnapshot(
	outDir: string,
	source: LoadedWithBundle
): { snapshotPath: string; snapshotSha256: string } {
	if (source.kind === 'bundle' && source.bundle) {
		const snapshotPath = 'prototype-snapshot.json';
		const content = JSON.stringify(source.bundle, null, 2) + '\n';
		writeFileSync(join(outDir, snapshotPath), content);
		return { snapshotPath, snapshotSha256: sha256Hex(content) };
	}
	const snapshotPath = 'prototype-snapshot.html';
	writeFileSync(join(outDir, snapshotPath), source.html);
	return { snapshotPath, snapshotSha256: sha256Hex(source.html) };
}

export function writeReferencePlanDocument(
	outDir: string,
	source: LoadedWithBundle,
	manifest: ReferenceCropsManifest,
	planName?: string
): string {
	const entries = Object.values(manifest.crops);
	const parts = [...new Set(entries.map((c) => c.part))].sort(
		(a, b) => Number(b === 'AppShell') - Number(a === 'AppShell') || a.localeCompare(b)
	);
	const pageParts = parts.filter((part) =>
		entries.some((c) => c.part === part && c.kind === 'page')
	);
	const compParts = parts.filter((part) => !pageParts.includes(part));
	const label = `${manifest.prototype.artifact}@${manifest.prototype.version}`;
	const snapshot = writePrototypeSnapshot(outDir, source);
	const plan = {
		schemaVersion: 1,
		name: planName ?? source.artifact,
		prototype: manifest.prototype,
		approval: manifest.approval,
		mockFixture: manifest.mockFixture,
		snapshotPath: snapshot.snapshotPath,
		snapshotSha256: snapshot.snapshotSha256,
		referenceCropsPath: 'reference-crops.json',
		referenceCropsSha256: manifest.manifestSha256,
		parts,
		sections: pageParts.map((name) => ({
			id: name,
			...pageRenderer(manifest.prototype.artifact, name),
			...(parts.includes('AppShell') ? { layout: 'AppShell' } : {}),
			content: `Approved prototype page ${name} from ${label}`,
			referenceCrops: resolvePartReferenceCrops(manifest, name)
		})),
		shared: compParts.map((name) => ({
			path: prototypeRendererPath(manifest.prototype.artifact, name),
			name,
			componentName: name,
			content:
				name === 'AppShell'
					? 'Layout (AppShell) · shared header, navigation, notifications, chat, page padding and safe areas'
					: `Approved prototype component ${name} from ${label}`,
			referenceCrops: resolvePartReferenceCrops(manifest, name)
		}))
	};
	const planFile = join(outDir, 'plan.json');
	writeFileSync(planFile, JSON.stringify(plan, null, 2) + '\n');
	return planFile;
}

export function mergeLayout(
	dir: string,
	outDir: string,
	prior: ReferenceCropsManifest,
	fresh: ReferenceCropsManifest
) {
	const crops = { ...prior.crops };
	for (const entry of Object.values(fresh.crops)) {
		if (entry.part !== 'AppShell')
			throw Error('Only layout additions can inherit prototype approval');
		crops[entry.id] = entry;
	}
	for (const entry of Object.values(prior.crops)) {
		if (!fresh.crops[entry.id]) copyFileSync(join(dir, entry.file), join(outDir, entry.file));
	}
	const merged = { ...prior, generatedAt: fresh.generatedAt, crops };
	return { ...merged, manifestSha256: computeManifestSha256(merged) };
}
