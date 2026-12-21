import { prototypeParts } from './checkUnitRegistry';
import { readFileSync } from 'node:fs';
import { basename, relative, join } from 'node:path';
import {
	designPath,
	workspaceFiles
} from '../../packages/hub/src/lib/explorer/readPartContractAndMedia';
import type design from '../../packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
import type { HubUnit } from './checkUnits.types';

function pagesUsing(pages: typeof design.pages, name: string) {
	const routes = new Set<string>();
	for (const group of ['own', 'all', 'via'] as const)
		for (const [key, page] of Object.entries(pages)) {
			const parts = page[group];
			if (parts && Object.values(parts).some((list) => (list as readonly string[]).includes(name)))
				routes.add(key);
		}
	return [...routes];
}

export function hubUnits(root: string, paths: string[]): HubUnit[] {
	const contract: typeof design = JSON.parse(readFileSync(join(root, designPath), 'utf8'));
	const parts = new Map<string, HubUnit>();
	const add = (kind: HubUnit['kind'], name: string, pages: string[], path?: string) => {
		const id = kind + '-' + name;
		if (!parts.has(id)) parts.set(id, { id, name, kind, pages, paths: [] });
		const files = parts.get(id)!.paths;
		if (path && !files.includes(path)) files.push(path);
	};
	for (const file of workspaceFiles(root)) {
		const name = basename(file, '.svelte');
		const route =
			name === 'HubComputersPage'
				? 'computers'
				: name === 'SchedulesPage'
					? 'reminders'
					: name.replace(/Page$/, '').toLowerCase();
		add('page', name, [route], relative(root, file));
	}
	for (const { id } of Object.values(contract.contracts)) {
		add(id.endsWith('Factory') ? 'factory' : 'component', id, pagesUsing(contract.pages, id));
	}
	for (const [name, pages] of Object.entries(prototypeParts)) add('component', name, pages);
	bindFiles(paths, parts, add);
	return [...parts.values()];
}
function bindFiles(
	paths: string[],
	parts: Map<string, HubUnit>,
	add: (kind: HubUnit['kind'], name: string, pages: string[], path: string) => void
) {
	for (const path of paths) {
		const source = basename(path, '.svelte');
		if (path.endsWith('.svelte') && /^packages\/(hub|reports)\/src\//.test(path)) {
			for (const kind of ['component', 'page'] as const)
				if (parts.has(kind + '-' + source)) add(kind, source, [], path);
		}
		const impl =
			/^packages\/(?:hub|reports)\/src\/lib\/(?:factories|projects-sessions\/hub-home)\/(\w+Factory)(?:\..*)?\.ts$/.exec(
				path
			);
		const spec = /^designs\/factories\/(\w+)\/factory.json$/.exec(path);
		const built = /^output\/(?:built-factories|build-plans\/factories)\/(\w+)\//.exec(path);
		const name = (impl ?? spec ?? built)?.[1];
		if (name && parts.has('factory-' + name)) add('factory', name, [], path);
	}
}
