const rowImport = "import ExplorerPartRow from '$reports/built/components/ExplorerPartRow.svelte';";
const props =
	'title={row.title} summary={row.summary} picture={row.preview?.thumbUrl} caption={row.preview?.caption}';
export function rowEdits(overview: boolean): [string | RegExp, string][] {
	const list: [string | RegExp, string][] = [
		[/<script lang=["']ts["']>/, '$&' + rowImport],
		[
			'</style>',
			'main .grid:has(> :global(.part-row)){display:grid;grid-template-columns:minmax(0,1fr);gap:var(--hx-space-8)}</style>'
		]
	];
	if (overview)
		list.push([
			/<article class='tile'><a class='tile-link' href=(\{[^\n]*?\x60\}) aria-label='Open (?:page|component)'>.*?<\/article>/g,
			'<ExplorerPartRow href=$1 ' + props + ' />'
		]);
	else
		list.push([
			/<a class="(?:tile|card)" href=(\{[^\n]*?\x60\})>[\s\S]*?<\/a>/,
			'<ExplorerPartRow href=$1 ' + props + ' />'
		]);
	return list;
}
