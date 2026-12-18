import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExplorerPartContract, ExplorerPartScreenshots } from './readLiveProjectParts.types';

const PAGE_SCREENSHOT_SLUGS: Record<string, string> = {
	HubHomePage: 'home',
	HubTasksDuetPage: 'tasks',
	HubProjectOverviewPage: 'projects',
	HubProjectFactoriesPage: 'factories',
	HubExplorePartsPage: 'explore',
	HubAgentsPage: 'agents',
	HubPlansPage: 'plans',
	HubSettingsPage: 'settings',
	HubVaultPage: 'vault'
};

const STATE_PROP_NAMES = new Set([
	'open',
	'panelOpen',
	'sampleMode',
	'desktopSplit',
	'splitWorkPersonal',
	'scope',
	'initialTab',
	'status',
	'loading',
	'disabled'
]);

function extractPropNames(source: string): string[] {
	const match = source.match(/let\s*\{([\s\S]*?)\}\s*(?::[\s\S]*?)?=\s*\$props\(/);
	if (!match) return [];
	const names: string[] = [];
	for (const raw of match[1].split(',')) {
		const token = raw
			.trim()
			.replace(/^\/\/.*$/gm, '')
			.trim();
		if (!token) continue;
		const idMatch = token.match(/^([A-Za-z_]\w*)/);
		if (idMatch) names.push(idMatch[1]);
	}
	return names;
}

/** @pure Extracts declared inputs, callback outputs, states, and error surfaces from Svelte source. */
export function parsePartContract(source: string): ExplorerPartContract {
	const props = extractPropNames(source);
	const outputs = props.filter((p) => /^on[A-Z]/.test(p));
	const inputs = props.filter((p) => !/^on[A-Z]/.test(p));
	const states = props.filter((p) => STATE_PROP_NAMES.has(p));
	const errors: string[] = [];
	if (props.includes('errorMessage') || /role=["']alert["']/.test(source)) {
		errors.push('Inline alert state');
	}
	if (/empty/i.test(source) && /\{:else\}/.test(source)) {
		states.push('empty');
	}
	return {
		inputs,
		outputs,
		states: [...new Set(states)],
		errors
	};
}

/** Resolves verified dark-mode desktop/phone screenshot URLs when files exist on disk. */
export function resolvePartScreenshots(
	root: string,
	name: string
): ExplorerPartScreenshots | undefined {
	const slug = PAGE_SCREENSHOT_SLUGS[name];
	if (!slug) return undefined;
	const snapDir = join(root, 'design-snapshots', '2026-12-18-built');
	const desktopFile = `${slug}-desktop.png`;
	const phoneFile = `${slug}-phone.png`;
	const shots: ExplorerPartScreenshots = {};
	if (existsSync(join(snapDir, desktopFile))) {
		shots.desktop = `/api/explore/screenshot/${desktopFile}`;
	}
	if (existsSync(join(snapDir, phoneFile))) {
		shots.phone = `/api/explore/screenshot/${phoneFile}`;
	}
	return shots.desktop || shots.phone ? shots : undefined;
}
