import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { bundleSchema } from './prototypeSchema';
import { prototypeHtml } from './prototypeView';
import { sha256Hex, readAndVerifyReferenceCrops } from './prototypeReferenceCropsSchema';
import { captureBundleViewport, captureHubViewport } from './prototypeCaptureFlows';
import { FIXED_TIME, openPrototypePage } from './prototypeCropPage';
export { openPrototypePage };
import {
	mergeLayout,
	buildReferenceCropsManifest,
	writeReferencePlanDocument
} from './prototypePlanArtifacts';
import type {
	CaptureCollector,
	CropViewport,
	LoadedWithBundle,
	PrototypeCropOptions,
	ReferenceCropsManifest
} from './prototypeReferenceCrops.types';

function resolveSourceFile(rawPath: string): string {
	if (!statSync(rawPath).isDirectory()) return rawPath;
	const jsonPath = join(rawPath, 'prototype.json');
	return existsSync(jsonPath) ? jsonPath : join(rawPath, 'index.html');
}

export function loadPrototypeSource(options: PrototypeCropOptions): LoadedWithBundle {
	const filePath = resolveSourceFile(resolve(options.root, options.source));
	const bytes = readFileSync(filePath);
	const sha256 = sha256Hex(bytes);
	const rel = relative(options.root, filePath);
	const sourcePath = rel.startsWith('..') ? basename(filePath) : rel;
	if (filePath.endsWith('.json')) {
		const bundle = bundleSchema.parse(JSON.parse(bytes.toString('utf8')));
		return {
			kind: 'bundle',
			html: prototypeHtml(bundle),
			assetDir: dirname(filePath),
			sourcePath,
			artifact: options.artifact ?? bundle.design.title,
			version: options.version ?? bundle.revision,
			sha256,
			bundle
		};
	}
	const dirName = basename(dirname(filePath));
	const version = options.version ?? (dirName.replace(/^source-/, '') || sha256.slice(0, 12));
	return {
		kind: 'html',
		html: bytes.toString('utf8'),
		assetDir: dirname(filePath),
		sourcePath,
		artifact: options.artifact ?? dirName,
		version,
		sha256
	};
}

/**
 * Renders an approved prototype headless across phone (390x844), tablet (834x1194), desktop (1440x900) DPR 1,
 * crops every page and marked component across states, and writes reference-crops.json + plan.json.
 */
export async function renderPrototypeReferenceCrops(options: PrototypeCropOptions): Promise<{
	outDir: string;
	manifestPath: string;
	planPath: string;
	manifest: ReferenceCropsManifest;
}> {
	if (options.layoutFrom) return extendLayout(options);
	if (options.approval.status !== 'approved') {
		throw new ExpectedCliError(
			'Prototype must be approved before generating plan reference crops.'
		);
	}
	const { manifest, source, outDir } = await captureReferences(options);
	const manifestPath = join(outDir, 'reference-crops.json');
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
	const planPath = writeReferencePlanDocument(outDir, source, manifest, options.planName);
	return { outDir, manifestPath, planPath, manifest };
}

export async function previewReferenceCrops(options: PrototypeCropOptions) {
	if (options.layoutFrom || options.approval.status !== 'unapproved')
		throw new ExpectedCliError('Preview cannot record approval.');
	const outDir = resolve(options.root, options.outDir);
	mkdirSync(dirname(outDir), { recursive: true });
	mkdirSync(outDir);
	const { manifest } = await captureReferences({ ...options, outDir });
	const manifestPath = join(outDir, 'preview-crops.json');
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
	return { outDir, manifestPath, manifest, planPath: undefined };
}

async function captureReferences(
	options: PrototypeCropOptions,
	source = loadPrototypeSource(options)
) {
	const outDir = resolve(options.root, options.outDir);
	mkdirSync(join(outDir, 'reference-crops'), { recursive: true });
	const chromium = await loadChromium(options.root);
	const browser = await chromium.launch({ headless: true, timeout: 30_000 });
	const collector: CaptureCollector = { crops: {}, missing: [] };
	const viewports: CropViewport[] = options.viewports?.length
		? options.viewports
		: ['phone', 'tablet', 'desktop'];
	try {
		await Promise.all(
			viewports.map(async (viewport) => {
				const page = await openPrototypePage(browser, source, viewport);
				try {
					if (source.kind === 'bundle' && source.bundle) {
						await captureBundleViewport(page, source.bundle, viewport, { options, collector });
					} else {
						await captureHubViewport(page, viewport, options, collector, source.html);
					}
				} finally {
					await page.context().close();
				}
			})
		);
	} finally {
		await browser.close();
	}
	const manifest = buildReferenceCropsManifest(source, options, collector, FIXED_TIME);
	return { manifest, source, outDir };
}

async function extendLayout(options: PrototypeCropOptions) {
	const dir = resolve(options.root, options.layoutFrom!);
	const prior = readAndVerifyReferenceCrops(dir, { verifyFiles: true });
	const source = loadPrototypeSource(options);
	const { artifact, version, sha256 } = prior.prototype;
	if (
		!prior.approval.proofSha256 ||
		source.kind !== 'html' ||
		source.artifact !== artifact ||
		source.version !== version ||
		source.sha256 !== sha256 ||
		prior.mockFixture.sha256 !== sha256 ||
		prior.mockFixture.fixedTime !== FIXED_TIME
	)
		throw new ExpectedCliError('Layout must use the exact approved prototype and mock fixture.');
	const outDir = resolve(options.root, options.outDir);
	mkdirSync(dirname(outDir), { recursive: true });
	mkdirSync(outDir);
	const opts = {
		...options,
		approval: prior.approval,
		mockFixtureSource: prior.mockFixture.source,
		partsFilter: ['AppShell'],
		statesFilter: undefined,
		viewports: undefined
	};
	const captured = await captureReferences(opts, source);
	const manifest = mergeLayout(dir, outDir, prior, captured.manifest);
	const manifestPath = join(outDir, 'reference-crops.json');
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
	const planPath = writeReferencePlanDocument(outDir, source, manifest, options.planName);
	return { outDir, manifestPath, planPath, manifest };
}
