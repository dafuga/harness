// @harness-uid u_ezclybsfl6
import type { Score } from './designReport.types';
import { compareDesign } from './designComparison';
import type { Design, Review } from './designInputs';

function table(headers: string[], rows: (string | number)[][]) {
	const line = (r: (string | number)[]) =>
		'| ' +
		r
			.map((x) => String(x).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' '))
			.join(' | ') +
		' |';
	return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}
const dash = '—';
function counts(score: Score, ref: Design, gen: Design, scope: 'main' | 'shared') {
	const eligible = (p: Design['parts'][number], page: Design) =>
		p.scope === scope && p.name !== page.root;
	const found = score.visual.filter((m) => eligible(m.ref, ref) && eligible(m.gen, gen));
	const reviewed = found.filter((m) => m.decision !== undefined);
	return [
		scope,
		found.length,
		ref.parts.filter((p) => eligible(p, ref)).length - found.length,
		gen.parts.filter((p) => eligible(p, gen)).length - found.length,
		reviewed.length ? reviewed.filter((m) => m.decision).length + '/' + reviewed.length : dash
	];
}
function action(p: Design['parts'][number]) {
	return (
		[p.action === 'build' ? 'no library match' : p.action, p.library].filter(Boolean).join(' · ') ||
		dash
	);
}
function visualRows(s: Score) {
	const values = s.visual.map(({ ref, gen, reason, iou }) => [
		ref.name,
		gen.name,
		ref.scope + ' → ' + gen.scope,
		action(ref) + ' → ' + action(gen),
		iou?.toFixed(3) ?? dash,
		reason
	]);
	for (const p of s.parts.missed) values.push([p.name, dash, p.scope, action(p), dash, 'Missed']);
	for (const p of s.parts.extra) values.push([dash, p.name, p.scope, action(p), dash, 'Extra']);
	const layout = (row: string[]) => row[0] === 'AppShell' || row[1] === 'AppShell';
	return values
		.sort((a, b) => Number(layout(b)) - Number(layout(a)))
		.map((row) => row.map((value) => (value === 'AppShell' ? 'Layout (AppShell)' : value)));
}
function dataRows(s: Score) {
	const rows = s.needs.matches.map(({ ref, gen, reason }) => [
		ref.name,
		gen.name,
		gen.description,
		reason
	]);
	for (const p of s.needs.missed) rows.push([p.name, dash, p.description, 'Missed']);
	for (const p of s.needs.extra) rows.push([dash, p.name, p.description, 'Extra']);
	return rows;
}
function cropSummary(s: Score, referenceCount: number) {
	const locations = s.visual.flatMap((m) => (m.iou === undefined ? [] : [m.iou]));
	const average = locations.length
		? (locations.reduce((a, b) => a + b, 0) / locations.length).toFixed(3)
		: dash;
	return (
		'Mean crop IoU ' +
		average +
		' over ' +
		locations.length +
		' of ' +
		referenceCount +
		' reference parts. Geometry is comparable only on the same artboard and blob.'
	);
}
function librarySummary(s: Score, ref: Design) {
	const required = ref.parts.filter((p) => p.scope === 'shared' && p.action === 'reuse');
	const correct = s.visual.filter(
		(m) =>
			m.ref.scope === 'shared' && m.gen.scope === 'shared' && m.ref.action === 'reuse' && m.decision
	);
	return (
		'Named library reuse found: ' +
		correct.length +
		'/' +
		required.length +
		'. Generated extras are measured against the desktop reference; some may be appropriate for the other supplied artboards.'
	);
}
export function designReport(ref: Design, gen: Design, review: Review) {
	const s = compareDesign(ref, gen, review);
	const differences = [
		...s.edges.missed.map((x) => ['Missed', x]),
		...s.edges.extra.map((x) => ['Extra', x])
	];
	return [
		'# ' + ref.page + ' design comparison',
		'',
		table(
			['Design scope', 'Found', 'Missed', 'Extra', 'Library decision agrees'],
			[
				['Data needs', s.needs.found, s.needs.missed.length, s.needs.extra.length, dash],
				counts(s, ref, gen, 'main'),
				counts(s, ref, gen, 'shared'),
				['All visual parts', s.parts.found, s.parts.missed.length, s.parts.extra.length, dash],
				['Direct uses', s.edges.found, s.edges.missed.length, s.edges.extra.length, dash]
			]
		),
		'',
		'The main-step counts exclude the full-page row supplied by the renderer. Names and documented design correspondences identify parts. A data field can serve more than one need. Library agreement requires the same reuse decision and the named library component when one is specified. The denominator includes matched parts with a reference decision.',
		'',
		librarySummary(s, ref),
		'',
		'## Parts and picture overlap',
		'',
		table(
			[
				'Reference',
				'Generated',
				'Placement',
				'Library decision (ref → gen)',
				'Crop IoU',
				'Match evidence'
			],
			visualRows(s)
		),
		'',
		cropSummary(s, ref.parts.length),
		'',
		'## Data needs',
		'',
		table(['Reference need', 'Generated need', 'Description', 'Match evidence'], dataRows(s)),
		'',
		'## Direct uses',
		'',
		differences.length ? table(['Result', 'Caller → part'], differences) : 'All direct uses agree.',
		''
	].join('\n');
}
