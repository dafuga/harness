import { mainCatalog, readBlobs } from './mainCatalog';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const kinds = ['pages', 'components', 'factories'] as const;
function sourcePaths(
	id: string,
	kind: string,
	metadata: Map<string, Buffer>,
	files: Set<string>
): string[] {
	if (kind === 'factories') {
		const prefix = 'output/built-factories/' + id + '/steps/';
		return [...files]
			.filter((p) => p.startsWith(prefix) && p.endsWith('.ts'))
			.concat('designs/factories/' + id + '/factory.json');
	}
	const manifest = metadata.get('specification/units/' + id + '.json');
	if (!manifest) return [];
	const sources: string[] = JSON.parse(manifest.toString()).owns?.source ?? [];
	return sources.filter((path) => files.has(path) && /\.(svelte|ts|js|css)$/.test(path));
}

export async function snapshot() {
	const { commit, date, entries, data, metadata } = await mainCatalog();
	const files = new Set(entries.map((e) => e.path));
	const project = {
		id: 'harness',
		name: 'Harness',
		role: 'owner',
		sourceRepository: 'dafuga/harness',
		ownerId: 'dafuga',
		createdAt: date,
		collaborationCommit: commit
	};
	const lists: Record<string, unknown[]> = {};
	const details: Record<string, unknown> = {};
	const changedParts: unknown[] = [];
	const pictures = readBlobs(
		entries.filter((e) => /^designs\/factories\/[^/]+\/sheet\.png$/.test(e.path))
	);
	const images: Record<string, string> = {};
	for (const kind of kinds) {
		const rows = data.details[kind].map((part, index) => {
			const sheet = pictures.get('designs/factories/' + part.id + '/sheet.png');
			const preview = sheet
				? { thumbUrl: '/api/preview-explorer/harness/images/' + part.id }
				: null;
			if (sheet) images[part.id] = sheet.toString('base64');
			const factory =
				'steps' in part
					? {
							title: part.name,
							group: /^(ProjectDetail|Reminders|TaskDetail|VaultRequests)Factory$/.test(part.name)
								? 'hub-operations'
								: 'build-pipeline',
							plainSummary: part.summary,
							stepNames: part.steps.map((s) => s.name || s.id)
						}
					: {};
			const props = { kind: kind.slice(0, -1), projectName: 'Harness', preview, ...factory };
			const paths = sourcePaths(part.id, kind, metadata, files);
			details[kind + '/' + part.id] = {
				...part,
				...props,
				sources: paths.map((path) => ({
					path,
					url:
						'https://github.com/dafuga/harness/blob/' +
						commit +
						'/' +
						path.split('/').map(encodeURIComponent).join('/')
				}))
			};
			const summary = data[kind][index];
			if (summary.id !== part.id) throw Error('Unsorted detail ' + part.id);
			return { ...summary, ...props };
		});
		lists[kind] = rows;
		changedParts.push(...rows.slice(0, 4));
	}
	return { commit, project, overview: { ...data.overview, changedParts }, lists, details, images };
}

export async function writeSnapshot(path: string) {
	const value = await snapshot();
	const { images, ...catalog } = value;
	const packed = gzipSync(JSON.stringify(catalog)).toString('base64');
	writeFileSync(path, JSON.stringify({ commit: value.commit, packed, images }));
	console.log(
		'GitHub main',
		value.commit,
		value.overview.counts,
		'compressed index',
		packed.length,
		'pictures',
		Object.keys(images).length
	);
}
if (import.meta.main) await writeSnapshot(process.argv[2]);
