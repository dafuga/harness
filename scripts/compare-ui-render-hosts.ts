import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { UI_PART_DEFAULT_PLAN_BARE_REPO_DIR } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';

export const DEFAULT_COMPARE_PARTS = ['Vault', 'ProjectParts', 'NeedsYouAnswer'] as const;
/** Strict cross-host pixel diff ceiling (1% of pixels); never raise to force parity. */
export const DEFAULT_MAX_DIFF_PIXEL_RATIO = 0.01;
export const DEFAULT_CHANNEL_TOLERANCE = 4;

const FORBIDDEN_SSH_USERS = new Set(['root', 'admin', 'administrator']);

export interface PngDiffMetrics {
	sameDimensions: boolean;
	widthA: number;
	heightA: number;
	widthB: number;
	heightB: number;
	diffPixels: number;
	totalPixels: number;
	diffRatio: number;
	maxChannelDelta: number;
}

export interface HostPartViewportDiff {
	part: string;
	file: string;
	metrics: PngDiffMetrics;
	passed: boolean;
}

export interface HostComparisonReport {
	parts: string[];
	hostA: string;
	hostB: string;
	codeSha256?: string;
	planCommit?: string;
	maxDiffPixelRatio: number;
	maxObservedDiffRatio: number;
	withinThreshold: boolean;
	recommendation: 'allow-nuc-render' | 'mb2-render-only-nuc-headless';
	comparisons: HostPartViewportDiff[];
}

export function assertNonRootSshUser(user: string): string {
	const clean = user.trim();
	if (!clean || FORBIDDEN_SSH_USERS.has(clean.toLowerCase())) {
		throw new Error(`Refused SSH user "${user}": administrator/root login is forbidden`);
	}
	return clean;
}

/** Decode two PNG buffers and measure per-pixel RGBA differences. */
export function comparePngBuffers(
	bufA: Buffer,
	bufB: Buffer,
	channelTolerance = DEFAULT_CHANNEL_TOLERANCE
): PngDiffMetrics {
	const imgA = PNG.sync.read(bufA);
	const imgB = PNG.sync.read(bufB);
	if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
		const totalPixels = Math.max(imgA.width * imgA.height, imgB.width * imgB.height, 1);
		return {
			sameDimensions: false,
			widthA: imgA.width,
			heightA: imgA.height,
			widthB: imgB.width,
			heightB: imgB.height,
			diffPixels: totalPixels,
			totalPixels,
			diffRatio: 1,
			maxChannelDelta: 255
		};
	}
	const totalPixels = imgA.width * imgA.height;
	let diffPixels = 0;
	let maxChannelDelta = 0;
	for (let i = 0; i < imgA.data.length; i += 4) {
		const dr = Math.abs(imgA.data[i] - imgB.data[i]);
		const dg = Math.abs(imgA.data[i + 1] - imgB.data[i + 1]);
		const db = Math.abs(imgA.data[i + 2] - imgB.data[i + 2]);
		const da = Math.abs(imgA.data[i + 3] - imgB.data[i + 3]);
		const delta = Math.max(dr, dg, db, da);
		if (delta > maxChannelDelta) maxChannelDelta = delta;
		if (delta > channelTolerance) diffPixels += 1;
	}
	return {
		sameDimensions: true,
		widthA: imgA.width,
		heightA: imgA.height,
		widthB: imgB.width,
		heightB: imgB.height,
		diffPixels,
		totalPixels,
		diffRatio: totalPixels > 0 ? diffPixels / totalPixels : 0,
		maxChannelDelta
	};
}

function readOptionalMeta(dir: string): { codeSha256?: string; planCommit?: string } {
	const metaPath = join(dir, 'meta.json');
	if (!existsSync(metaPath)) return {};
	const parsed = JSON.parse(readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
	return {
		codeSha256: typeof parsed['codeSha256'] === 'string' ? parsed['codeSha256'] : undefined,
		planCommit: typeof parsed['planCommit'] === 'string' ? parsed['planCommit'] : undefined
	};
}

/**
 * Compare rendered PNGs for each part across two host capture directories.
 * Refuses mismatched codeSha256/planCommit so stale parent versions are never compared.
 */
export function compareHostCaptureDirs(
	dirA: string,
	dirB: string,
	options: {
		parts?: readonly string[];
		hostA?: string;
		hostB?: string;
		maxDiffPixelRatio?: number;
		channelTolerance?: number;
	} = {}
): HostComparisonReport {
	const parts = [...(options.parts ?? DEFAULT_COMPARE_PARTS)];
	const hostA = options.hostA ?? 'harbor-mbp-2';
	const hostB = options.hostB ?? 'dcnuc3';
	const maxDiffPixelRatio = options.maxDiffPixelRatio ?? DEFAULT_MAX_DIFF_PIXEL_RATIO;
	const channelTolerance = options.channelTolerance ?? DEFAULT_CHANNEL_TOLERANCE;
	const metaA = readOptionalMeta(dirA);
	const metaB = readOptionalMeta(dirB);
	if (metaA.codeSha256 && metaB.codeSha256 && metaA.codeSha256 !== metaB.codeSha256) {
		throw new Error(`Refused comparison: codeSha256 mismatch (${metaA.codeSha256} vs ${metaB.codeSha256})`);
	}
	if (metaA.planCommit && metaB.planCommit && metaA.planCommit !== metaB.planCommit) {
		throw new Error(`Refused comparison: planCommit mismatch (${metaA.planCommit} vs ${metaB.planCommit})`);
	}

	const comparisons: HostPartViewportDiff[] = [];
	for (const part of parts) {
		const partDirA = join(dirA, part);
		const partDirB = join(dirB, part);
		if (!existsSync(partDirA) || !existsSync(partDirB)) {
			throw new Error(`Missing capture folder for part "${part}"`);
		}
		const pngs = readdirSync(partDirA)
			.filter((f) => f.endsWith('.png'))
			.sort();
		if (!pngs.length) throw new Error(`No PNG captures found for part "${part}"`);
		for (const file of pngs) {
			const fileB = join(partDirB, file);
			if (!existsSync(fileB)) {
				throw new Error(`Missing ${hostB} capture for ${part}/${file}`);
			}
			const metrics = comparePngBuffers(
				readFileSync(join(partDirA, file)),
				readFileSync(fileB),
				channelTolerance
			);
			comparisons.push({
				part,
				file,
				metrics,
				passed: metrics.sameDimensions && metrics.diffRatio <= maxDiffPixelRatio
			});
		}
	}

	const maxObservedDiffRatio = comparisons.reduce((m, c) => Math.max(m, c.metrics.diffRatio), 0);
	const withinThreshold = comparisons.every((c) => c.passed);
	return {
		parts,
		hostA,
		hostB,
		codeSha256: metaA.codeSha256 ?? metaB.codeSha256,
		planCommit: metaA.planCommit ?? metaB.planCommit,
		maxDiffPixelRatio,
		maxObservedDiffRatio,
		withinThreshold,
		recommendation: withinThreshold ? 'allow-nuc-render' : 'mb2-render-only-nuc-headless',
		comparisons
	};
}

function parseFlag(args: string[], flag: string): string | undefined {
	const idx = args.indexOf(flag);
	return idx >= 0 ? args[idx + 1] : undefined;
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const partsArg = parseFlag(args, '--parts');
	const parts = partsArg ? partsArg.split(',').map((s) => s.trim()).filter(Boolean) : [...DEFAULT_COMPARE_PARTS];
	const nucUser = assertNonRootSshUser(parseFlag(args, '--nuc-user') ?? 'harness');
	if (args.includes('--dry-run')) {
		console.log(
			JSON.stringify(
				{
					mode: 'dry-run',
					parts,
					hostA: 'harbor-mbp-2',
					hostB: 'dcnuc3',
					nucUser,
					planBareRepoDir: UI_PART_DEFAULT_PLAN_BARE_REPO_DIR,
					maxDiffPixelRatio: DEFAULT_MAX_DIFF_PIXEL_RATIO,
					note: 'Ready to run once direct harness SSH access to dcnuc3 is enabled.'
				},
				null,
				2
			)
		);
		process.exit(0);
	}
	const dirA = parseFlag(args, '--dir-mb2');
	const dirB = parseFlag(args, '--dir-nuc');
	if (!dirA || !dirB) {
		console.error('Usage: bun scripts/compare-ui-render-hosts.ts --dry-run | --dir-mb2 <dir> --dir-nuc <dir> [--parts Vault,ProjectParts,NeedsYouAnswer]');
		process.exit(1);
	}
	const report = compareHostCaptureDirs(dirA, dirB, { parts });
	console.log(JSON.stringify(report, null, 2));
	process.exit(report.withinThreshold ? 0 : 2);
}
