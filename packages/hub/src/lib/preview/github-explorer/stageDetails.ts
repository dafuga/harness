import { rowEdits } from './stageRows';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Apply small corrections only to detached receipt copies. Fail if an input has changed.
export function stageDetails(root: string) {
	const files: { path: string; sha256: string }[] = [];
	function update(path: string, edits: [string | RegExp, string][]) {
		const file = join(root, path);
		let text = readFileSync(file, 'utf8');
		for (const [pattern, value] of edits) {
			const next = text.replace(pattern, value);
			if (next === text) throw Error('Explorer receipt changed: ' + path);
			text = next;
		}
		writeFileSync(file, text);
		files.push({ path, sha256: createHash('sha256').update(text).digest('hex') });
	}
	const built = 'packages/reports/src/built/';
	const revision = `<details data-revision style="overflow-wrap:anywhere"><summary title={project.collaborationCommit} style="cursor:pointer">{project.collaborationCommit.slice(0,8)}</summary>{project.collaborationCommit}</details>`;
	const freshness: [string, string] = [
		'</dl>',
		'</dl>{#if project.updated}<p data-refresh>Updated {project.updated} · Refreshes with the next preview build from GitHub main.</p>{/if}'
	];
	update(built + 'components/ProjectCard.svelte', [
		freshness,
		['<span class="meta-commit">{project.collaborationCommit}</span>', revision]
	]);
	update(built + 'pages/HubProjectDetailPage.svelte', [
		freshness,
		[
			"{project.collaborationCommit || 'No commit yet'}",
			'{#if project.collaborationCommit}' + revision + '{:else}No commit yet{/if}'
		]
	]);
	const fit: [string, string] = [
		'</style>',
		`
 main :global(.ex-gallery-shot){max-height:22rem;max-width:32rem;grid-template-rows:minmax(0,1fr);overflow:hidden}
 main :global(.ex-gallery-shot img){min-height:0;max-height:20rem;object-fit:contain}
 </style>`
	];
	const gallery: [RegExp, string] = [
		/<ExplorerCaptureGallery items=\{[^\n]+?\} \/>/,
		'{#if part.gallery?.some(item => !item.missing)}$&{:else}<p>No picture yet</p>{/if}'
	];
	update('src/pages/ProjectComponentDetail.svelte', [
		gallery,
		fit,
		[
			'</style>',
			`
 @media(min-width:761px){
 main table{table-layout:fixed}
 main th:nth-child(2),main td:nth-child(2){width:max(7rem,24%)}
 main td.name{white-space:normal}
 }
 </style>`
		]
	]);
	update('src/pages/ProjectPageDetail.svelte', [
		gallery,
		fit,
		[
			/part.verificationNote \? 'Recorded'/g,
			"part.verification && part.verification !== 'unknown' ? 'Recorded'"
		]
	]);
	update('src/pages/ProjectFactoryDetail.svelte', [
		[
			/(<img src=\{part.preview.thumbUrl\}[^\n]+\s*<\/div>\s*)\{\/if\}/,
			'$1{#if part.preview.caption}<p>{part.preview.caption}</p>{/if}{:else}<p class="card full">No picture yet</p>{/if}'
		]
	]);
	for (const page of ['ProjectPages', 'ProjectComponents', 'ProjectParts']) {
		update('src/pages/' + page + '.svelte', rowEdits(page === 'ProjectParts'));
	}
	return files;
}
