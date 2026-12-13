// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { z } from 'zod';
import { uiStates } from './uiWiringPlan';
import type { DesignArtboardSource, ViewViewport } from './uiWiringViews.types';

const record = z.record(z.string(), z.unknown());
const viewportNames = new Set<ViewViewport>(['desktop', 'tablet', 'phone']);

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function safeRead(file: string): string | undefined {
	if (!existsSync(file)) return undefined;
	try {
		return readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
}

function parseMetaSize(html: string): { width?: number; height?: number } {
	const match = /<meta[^>]+name=["']artboard-size["'][^>]+content=["'](\d+)x(\d+)["']/i.exec(html);
	if (!match) return {};
	const width = Number(match[1]);
	const height = Number(match[2]);
	return width > 0 && height > 0 ? { width, height } : {};
}

function viewportByName(name: string): ViewViewport | undefined {
	const lower = name.toLowerCase();
	if (/phone|mobile/.test(lower)) return 'phone';
	if (/tablet|ipad/.test(lower)) return 'tablet';
	if (/desktop|wide/.test(lower)) return 'desktop';
	return undefined;
}

function viewportByWidth(width?: number): ViewViewport | undefined {
	if (typeof width !== 'number') return undefined;
	if (width <= 520) return 'phone';
	return width <= 960 ? 'tablet' : 'desktop';
}

function inferViewport(
	raw: Record<string, unknown>,
	name: string,
	width?: number
): ViewViewport | undefined {
	const explicit = text(raw.viewport).toLowerCase() as ViewViewport;
	if (viewportNames.has(explicit)) return explicit;
	return viewportByName(name) ?? viewportByWidth(width);
}

function inferState(raw: Record<string, unknown>, name: string): string | undefined {
	const explicit = text(raw.state);
	if (explicit) return explicit;
	const lower = name.toLowerCase();
	for (const state of uiStates) {
		if (
			lower.includes(`state:${state}`) ||
			lower.includes(`— ${state}`) ||
			lower.includes(`(${state})`)
		)
			return state;
	}
	return undefined;
}

function readArtboardHtml(root: string, baseDir: string, entry: Record<string, unknown>): string {
	const inline = text(entry.html) || text(entry.content) || text(entry.markup);
	if (inline?.includes('<')) return inline;
	const rel = text(entry.path) || text(entry.file);
	if (!rel) return '';
	const target = isAbsolute(rel) ? rel : resolve(root, rel);
	const fromRoot = safeRead(target);
	if (fromRoot) return fromRoot;
	return safeRead(resolve(baseDir, rel)) ?? '';
}

function normalizeEntry(
	root: string,
	baseDir: string,
	raw: unknown,
	index: number
): DesignArtboardSource | undefined {
	const entry = record.safeParse(raw).data;
	if (!entry) return undefined;
	const html = readArtboardHtml(root, baseDir, entry);
	if (!html) return undefined;
	const name = text(entry.name) || text(entry.title) || text(entry.id) || `artboard-${index + 1}`;
	const meta = parseMetaSize(html);
	const width = typeof entry.width === 'number' ? entry.width : meta.width;
	const height = typeof entry.height === 'number' ? entry.height : meta.height;
	const component = text(entry.component) || undefined;
	const state = inferState(entry, name);
	const viewport = inferViewport(entry, name, width);
	return { name, html, viewport, width, height, component, state };
}

function collectFromArray(root: string, baseDir: string, value: unknown): DesignArtboardSource[] {
	if (!Array.isArray(value)) return [];
	const out: DesignArtboardSource[] = [];
	for (let i = 0; i < value.length; i++) {
		const parsed = normalizeEntry(root, baseDir, value[i], i);
		if (parsed) out.push(parsed);
	}
	return out;
}

function loadManifestFile(root: string, filePath: string): DesignArtboardSource[] {
	const full = isAbsolute(filePath) ? filePath : resolve(root, filePath);
	const raw = safeRead(full);
	if (!raw) return [];
	try {
		const parsed = record.safeParse(JSON.parse(raw)).data;
		if (!parsed) return [];
		return collectFromArray(root, dirname(full), parsed.artboards);
	} catch {
		return [];
	}
}

function candidateManifests(root: string, target: string): string[] {
	const clean = target.replace(/[^A-Za-z0-9_-]/g, '');
	if (!clean) return [];
	return [
		join(root, 'designs', 'pages', `${clean}.json`),
		join(root, 'designs', 'pages', `Hub${clean}Page.json`)
	];
}

function loadV2ReviewArtboards(root: string, target: string): DesignArtboardSource[] {
	const clean = target.replace(/[^A-Za-z0-9_-]/g, '');
	if (!clean) return [];
	const dir = join(root, 'designs', 'hub-inbox-layout-review');
	const out: DesignArtboardSource[] = [];
	const specs: Array<[ViewViewport, number, number]> = [
		['desktop', 1440, 900],
		['tablet', 768, 1024],
		['phone', 390, 844]
	];
	for (const [vp, width, height] of specs) {
		const html = safeRead(join(dir, `${clean}-${vp}.html`));
		if (html) out.push({ name: `${clean}: ${vp}`, html, viewport: vp, width, height });
	}
	return out;
}

export function resolveDesignArtboards(
	root: string,
	input: Record<string, unknown>,
	target: string
): DesignArtboardSource[] {
	const found: DesignArtboardSource[] = [];
	const manifest = record.safeParse(input.manifest).data;
	for (const list of [
		input.designArtboards,
		input.artboards,
		input.componentArtboards,
		input.stateArtboards,
		manifest?.artboards
	]) {
		found.push(...collectFromArray(root, root, list));
	}
	const manifestPath = text(input.manifestPath);
	if (manifestPath) found.push(...loadManifestFile(root, manifestPath));
	if (!found.length) found.push(...loadV2ReviewArtboards(root, target));
	if (!found.length) {
		for (const file of candidateManifests(root, target)) {
			const loaded = loadManifestFile(root, file);
			if (loaded.length) {
				found.push(...loaded);
				break;
			}
		}
	}
	if (!/^(Hub)?TaskDetail(Page)?$/.test(target)) return found;
	// Retain the source board. The plan and its crops show the read-only note.
	return found.map((board) => ({
		...board,
		html: board.html.replace(
			/(<div class="ny-latest-note">)\s*<span class="ny-note-mark">(?:(?!<\/span>)[\s\S])*<\/span>\s*(?=<p\b)/gi,
			'$1'
		)
	}));
}

export function pickArtboardForViewport(
	boards: DesignArtboardSource[],
	viewport: ViewViewport
): DesignArtboardSource | undefined {
	if (!boards.length) return undefined;
	const exact = boards.find((b) => b.viewport === viewport);
	if (exact) return exact;
	if (viewport === 'tablet') {
		return boards.find((b) => b.viewport === 'desktop') ?? boards[0];
	}
	return boards[0];
}
