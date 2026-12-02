import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
export const artboard = 'designs/example/Example.html';
export const page = 'reports.component.example-page';
export const row = 'reports.component.example-row';
const dataId = 'reports.module.example-data';
export const caller = 'reports.component.example-list';
async function cardManifest() {
	return JSON.parse(
		await readFile(
			new URL(
				'../../specification/units/reports.component.explorer-ui-explorer-kit-card.json',
				import.meta.url
			),
			'utf8'
		)
	);
}

export async function seedPage(root: string) {
	const registry = join(root, 'specification/units');
	await mkdir(registry, { recursive: true });
	const template = await cardManifest();
	for (const [id, name, edges] of [
		[page, 'ExamplePage', [row]],
		[row, 'Row', [dataId]],
		[dataId, 'ExampleData', []],
		[caller, 'List', [page]]
	] as const) {
		const manifest = {
			...template,
			id,
			title: name,
			kind: id === dataId ? 'module' : 'component',
			preview: id === dataId ? undefined : template.preview,
			owns: { source: ['src/components/' + name + '.svelte'], symbols: [name] },
			dependencies: edges.map((unit) => ({ unit, via: 'import', origin: 'derived' }))
		};
		await writeFile(join(registry, id + '.json'), JSON.stringify(manifest));
	}
}
export async function writeComposition(
	root: string,
	sourceRevision: string,
	git: (...args: string[]) => string
) {
	const folder = 'specification/evidence/build-plans/example';
	const spec = join(root, 'specification/features/planned');
	await mkdir(spec, { recursive: true });
	await mkdir(join(root, folder), { recursive: true });
	await writeFile(
		join(root, folder, 'example.png'),
		Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cL9sAAAAASUVORK5CYII=',
			'base64'
		)
	);
	await writeFile(
		join(spec, 'example.md'),
		[
			'---',
			'buildKind: page',
			'buildTarget: ExamplePage',
			'buildTargetUnit: ' + page,
			'sourceRevision: ' + sourceRevision,
			'reviewArtboard: ' + artboard,
			'designRevision: ' + sourceRevision,
			'designCanvas: example',
			'---'
		].join('\n')
	);
	const image = 'example.png';
	const blob = git('hash-object', join(root, folder, image));
	const crop = { selector: 'main', rect: { x: 0, y: 0, width: 1, height: 1 }, blob };
	await writeFile(
		join(root, folder, 'crops.json'),
		JSON.stringify({
			artboard,
			revision: sourceRevision,
			artboardBlob: git('rev-parse', sourceRevision + ':' + artboard),
			crops: { [image]: crop }
		})
	);
	const parts = sampleParts(image);
	await writeFile(
		join(spec, 'example.plan.json'),
		JSON.stringify({ artboard, folder, sourceRevision, designRevision: sourceRevision, parts })
	);
}

function sampleParts(image: string) {
	return {
		[page]: { image, uses: ['example.section'] },
		'example.section': {
			image,
			name: 'Settings section',
			pattern: 'section',
			change: 'Show page settings.',
			uses: ['example.chip']
		},
		'example.chip': {
			image,
			name: 'Agent chip',
			pattern: 'chip',
			change: 'Show the chosen agent.',
			uses: [row]
		},
		[row]: { image, pattern: 'row' }
	};
}
