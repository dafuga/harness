// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { canvasManifest } from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import {
	canonicalRank,
	extractPageSummary,
	findDuplicateReason,
	hasPairingNaming,
	inferUserFlow
} from './designPageSimilarity';
import { drawnCanvasName } from './drawnDesignApproval';
import type {
	DesignPageInventory,
	DiscoveredPageEntry,
	DiscoverPagesOptions,
	FlaggedPageEntry
} from './designPageInventory.types';

const pageTitlePattern = /^([A-Za-z0-9]+): drawn from references/;
const pairingRuleMessage =
	'Uses forbidden "pairing" naming (Daniel: no manual pairing; use device-trust naming with Google sign-in + number match + Face ID).';

async function readApprovedSet(root: string): Promise<Set<string>> {
	const dir = join(root, 'designs/pages');
	if (!existsSync(dir)) return new Set();
	const files = await readdir(dir);
	return new Set(
		files.filter((file) => file.endsWith('.json')).map((file) => file.replace(/\.json$/, ''))
	);
}

async function readCanvasEntry(
	root: string,
	slug: string,
	approvedSet: Set<string>
): Promise<DiscoveredPageEntry | undefined> {
	if (slug.endsWith('-shared-palette')) return undefined;
	const manifestPath = join(root, 'designs', slug, 'canvas.json');
	if (!existsSync(manifestPath)) return undefined;
	const manifest = canvasManifest(await readFile(manifestPath, 'utf8'));
	const matched = pageTitlePattern.exec(manifest.title);
	if (!matched) return undefined;
	const page = matched[1];
	const firstBoard = manifest.artboards[0]?.file;
	const htmlPath = firstBoard ? join(root, 'designs', slug, firstBoard) : undefined;
	const html = htmlPath && existsSync(htmlPath) ? await readFile(htmlPath, 'utf8') : '';
	const summary = extractPageSummary(page, manifest.title, html);
	const entry: DiscoveredPageEntry = {
		page,
		canvas: slug,
		approved: approvedSet.has(page),
		...summary
	};
	const flow = inferUserFlow(entry);
	return flow ? { ...entry, flow } : entry;
}

/** Filter candidate page entries: one page per flow, no near-duplicates, no pairing naming. */
export function auditDesignPageEntries(
	entries: DiscoveredPageEntry[],
	approvedNames: string[] = [],
	options: DiscoverPagesOptions = {}
): DesignPageInventory {
	const sorted = [...entries].sort(
		(a, b) => canonicalRank(a) - canonicalRank(b) || a.page.localeCompare(b.page)
	);
	const kept: DiscoveredPageEntry[] = [];
	const flagged: FlaggedPageEntry[] = [];
	for (const entry of sorted) {
		const reasons: string[] = [];
		if (hasPairingNaming(entry.page, entry.purpose)) reasons.push(pairingRuleMessage);
		const dupMatch = kept
			.map((existing) => ({
				page: existing.page,
				reason: findDuplicateReason(existing, entry)
			}))
			.find((match) => match.reason !== undefined);
		if (dupMatch?.reason) reasons.push(dupMatch.reason);
		if (reasons.length) {
			flagged.push({
				page: entry.page,
				canvas: entry.canvas,
				reasons,
				...(dupMatch ? { duplicateOf: dupMatch.page } : {})
			});
		} else {
			kept.push(entry);
		}
	}
	const pages = options.includeApproved ? kept : kept.filter((entry) => !entry.approved);
	return { pages, flagged, approved: [...approvedNames].sort() };
}

/** Discover unapproved pages from designs/, keeping one canonical page per user flow. */
export async function discoverDesignPages(
	root: string,
	options: DiscoverPagesOptions = {}
): Promise<DesignPageInventory> {
	const approvedSet = await readApprovedSet(root);
	const designsDir = join(root, 'designs');
	const entries: DiscoveredPageEntry[] = [];
	if (existsSync(designsDir)) {
		const dirs = await readdir(designsDir, { withFileTypes: true });
		for (const dir of dirs) {
			if (!dir.isDirectory() || dir.name === 'pages') continue;
			const entry = await readCanvasEntry(root, dir.name, approvedSet);
			if (entry) entries.push(entry);
		}
	}
	return auditDesignPageEntries(entries, [...approvedSet], options);
}

function buildCandidate(
	name: string,
	canvas: string,
	goal: string | undefined,
	existing: DiscoveredPageEntry | undefined
): DiscoveredPageEntry {
	const trimmedGoal = goal?.trim();
	const parts = [trimmedGoal, existing?.purpose].filter((v): v is string => Boolean(v));
	const purpose = parts.join(' — ') || name;
	const keyElements = existing?.keyElements ?? (parts.length ? parts : [name]);
	const candidate: DiscoveredPageEntry = {
		page: name,
		canvas,
		approved: existing?.approved ?? false,
		purpose,
		keyElements
	};
	const flow = inferUserFlow(candidate);
	return flow ? { ...candidate, flow } : candidate;
}

/** Check a target page before drawing: reject pairing naming and near-duplicates of existing pages. */
export async function checkPageBeforeDraw(
	root: string,
	name: string,
	options: { goal?: string } = {}
): Promise<FlaggedPageEntry | undefined> {
	const canvas = drawnCanvasName(name);
	const existing = await readCanvasEntry(root, canvas, await readApprovedSet(root));
	const candidate = buildCandidate(name, canvas, options.goal, existing);
	const reasons: string[] = [];
	if (hasPairingNaming(name, [options.goal, existing?.purpose].filter(Boolean).join(' '))) {
		reasons.push(pairingRuleMessage);
	}
	const inventory = await discoverDesignPages(root, { includeApproved: true });
	const dupMatch = inventory.pages
		.filter((entry) => entry.page !== name)
		.map((entry) => ({ page: entry.page, reason: findDuplicateReason(entry, candidate) }))
		.find((match) => match.reason !== undefined);
	if (dupMatch?.reason) reasons.push(dupMatch.reason);
	if (!reasons.length) return undefined;
	return {
		page: name,
		canvas,
		reasons,
		...(dupMatch ? { duplicateOf: dupMatch.page } : {})
	};
}

/** Format discovered pages and flagged exclusions for `harness design pages`. */
export function formatDesignPages(inventory: DesignPageInventory): string {
	const lines = [
		`Pages to draw (${inventory.pages.length}):`,
		...inventory.pages.map((p) => `- ${p.page} (${p.canvas})${p.flow ? ` [${p.flow}]` : ''}`)
	];
	if (inventory.flagged.length) {
		lines.push('', `Excluded / flagged (${inventory.flagged.length}):`);
		for (const item of inventory.flagged) {
			lines.push(`- ${item.page}: ${item.reasons.join(' ')}`);
		}
	}
	return lines.join('\n');
}
