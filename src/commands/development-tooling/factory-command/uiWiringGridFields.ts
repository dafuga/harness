import type { ExtractedDataField } from './uiWiringDataFields.types';

export function stripTags(html: string): string {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&middot;|&#183;/gi, '·')
		.replace(/&rarr;|&larr;|&nbsp;|&#\d+;|&[a-z]+;/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function attribute(tag: string, key: string) {
	return new RegExp(`\\s${key}=["']([\\w-]+)["']`, 'i').exec(tag)?.[1];
}

function buttonSelector(tag: string) {
	const id = attribute(tag, 'id');
	const cls = attribute(tag, 'class');
	if (id) return '#' + id;
	return cls ? 'button.' + cls : '';
}

function rowData(html: string) {
	const fields = new Map<string, string>();
	for (const [, key, text] of html.matchAll(
		/<(?:h2|p|div)\b[^>]*class=["'][^"']*\bny-(q|state|project|kind)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:h2|p|div)>/gi
	))
		fields.set(key === 'q' ? 'title' : key, stripTags(text));
	for (const [, key] of html.matchAll(/\sdata-field=["']([\w-]+)["']/gi)) fields.set(key, key);
	const buttons = [...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi)].map(
		([, tag, body]) => ({
			label: stripTags(body),
			selector: buttonSelector(tag),
			action: attribute(tag, 'data-action')
		})
	);
	const signature = JSON.stringify([
		Array.from(fields.keys()),
		buttons.map((b) => [b.label, b.action]),
		[...html.matchAll(/\shref=["']([^"']*)/gi)].map((m) => m[1])
	]);
	return { fields, buttons, signature };
}

function sameRows(rows: ReturnType<typeof rowData>[]) {
	return (
		rows.length > 1 &&
		rows[0].fields.size > 0 &&
		rows.every((row) => row.signature === rows[0].signature)
	);
}

function repeatedOperations(rows: ReturnType<typeof rowData>[]) {
	return rows[0].buttons.flatMap(({ label }, i) => {
		const selectors = rows.flatMap((row) =>
			row.buttons[i].selector ? [row.buttons[i].selector] : []
		);
		return label && selectors.length === rows.length ? [{ label, selectors }] : [];
	});
}

function buildListField(
	tag: string,
	selector: string,
	name: string | undefined,
	rows: ReturnType<typeof rowData>[]
): ExtractedDataField {
	const field = name ?? attribute(tag, 'id') ?? 'items';
	const itemFields = [...new Set(rows.flatMap((row) => Array.from(row.fields.keys())))];
	return {
		tag: tag.slice(1, 3),
		selector,
		field,
		label: field,
		list: { itemFields },
		component: attribute(tag, 'data-component'),
		operations: sameRows(rows) ? repeatedOperations(rows) : []
	};
}

function pushStaticRowFields(
	rows: ReturnType<typeof rowData>[],
	selector: string,
	out: ExtractedDataField[]
) {
	rows.forEach(({ fields }, i) => {
		for (const [key, label] of fields) {
			if (!label || !['title', 'state'].includes(key)) continue;
			const title = key === 'title';
			out.push({
				tag: title ? 'h2' : 'div',
				selector: `${selector} > li:nth-of-type(${i + 1}) .ny-${title ? 'q' : 'state'}`,
				field: label,
				label
			});
		}
	});
}

export function extractGridFields(content: string, out: ExtractedDataField[]) {
	for (const [, tag, body] of content.matchAll(/(<[uo]l\b[^>]*>)([\s\S]*?)<\/[uo]l>/gi)) {
		const name = attribute(tag, 'data-list');
		if (!name && !/class=["'][^"']*\bny-grid\b/.test(tag)) continue;
		const rows = [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => rowData(m[1]));
		const selector = name ? `[data-list="${name}"]` : 'main .ny-grid';
		if (name || sameRows(rows)) out.push(buildListField(tag, selector, name, rows));
		else pushStaticRowFields(rows, selector, out);
	}
}
