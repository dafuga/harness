import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const previewId = /^([a-z][a-z-]*)\/unit\/(.+)$/;

/** Kebab case, as the build benchmark spells a module's target ID. */
function kebab(name: string): string {
	return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Registered units and the component each one owns. A shared or route file name is not a name. */
function moduleNames(root: string): Map<string, string> {
	const directory = join(root, 'specification', 'units');
	const components = new Map<string, string[]>();
	const ids: string[] = [];
	for (const file of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
		const unit = JSON.parse(readFileSync(join(directory, file), 'utf8'));
		const sources: string[] = unit.owns?.source ?? [];
		ids.push(unit.id);
		const [component, ...others] = sources.filter((path) => path.endsWith('.svelte'));
		if (!component || others.length || basename(component).startsWith('+')) continue;
		const name = kebab(basename(component, '.svelte'));
		components.set(name, [...(components.get(name) ?? []), unit.id]);
	}
	const names = new Map(ids.map((id) => [id, id.replaceAll('.', '-')]));
	for (const [name, owners] of components) if (owners.length === 1) names.set(owners[0], name);
	return names;
}

/** Name preview rows after their registered component, and drop previews of anything else. */
export function namePreviewRows(jsonl: string, root: string): string {
	let names: Map<string, string> | undefined;
	const kept = jsonl.split('\n').flatMap((line) => {
		if (!line.trim()) return [];
		const row = JSON.parse(line);
		const [, app, unit] = previewId.exec(row.pageId) ?? [];
		if (!unit) return [line];
		names ??= moduleNames(root);
		const name = names.get(unit);
		return name ? [JSON.stringify({ ...row, pageId: `${app}/modules/${name}` })] : [];
	});
	return kept.length ? `${kept.join('\n')}\n` : '';
}
