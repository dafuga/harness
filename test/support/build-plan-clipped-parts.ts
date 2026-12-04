const strip = 'position:absolute;box-sizing:border-box;font-size:8px;line-height:10px';
const chip = (left: number, width: number, text: string, count: number) =>
	`<button aria-label="Filter chip" style="${strip};left:${left}px;top:8px;width:${width}px;height:16px;margin:0;padding:2px 4px;border:1px solid #999;background:#fff;text-align:right;white-space:nowrap">${text} <span style="padding:0 2px;background:#def">${count}</span></button>`;
const commit = (top: number, text: string) =>
	`<p aria-label="Commit row" style="${strip};left:8px;top:${top}px;width:112px;height:12px;margin:0;padding:1px 0">${text}</p>`;
/**
 * Small parts of the example board, in one bare strip under its other content. Its first line holds
 * two filter chips three pixels apart, each with a count pill inside; an uppercase day label; a badge
 * holding an icon beside its word; and a pill badge. Its second holds two commit rows two pixels apart.
 */
export const clippedParts =
	`<div aria-label="Schedule strip" style="position:absolute;left:8px;top:424px;width:384px;height:56px">` +
	chip(0, 40, 'All', 3) +
	chip(43, 64, 'Routines', 5) +
	`<h6 aria-label="Day label" style="${strip};left:130px;top:8px;width:60px;height:12px;margin:0;padding:1px 0;font-weight:normal;letter-spacing:1px">TOMORROW</h6>` +
	`<span aria-label="Recurrence badge" style="${strip};left:220px;top:8px;width:44px;height:14px;padding:2px 4px;background:#eee;white-space:nowrap"><svg width="8" height="8" style="background:#555"></svg> Daily</span>` +
	`<span aria-label="Paused badge" style="${strip};left:300px;top:8px;width:48px;height:14px;padding:2px 6px;border-radius:7px;background:#ddd">Paused</span>` +
	commit(36, 'a1b2c3 Fix the list') +
	commit(50, 'd4e5f6 Add a field') +
	'</div>';
/** The shared parts the strip adds, after the other ones. */
export const clippedNames = [
	'Filter chip',
	'Day label',
	'Recurrence badge',
	'Paused badge',
	'Commit row'
];
/** What the pretend first model lists for them, as source text for its script. */
export const clippedComponents = clippedNames
	.map(
		(name) =>
			`,{name:'${name}',description:'One ${name.toLowerCase()}.',usedBy:['ExamplePage'],decision:'new',library:''}`
	)
	.join('');
/**
 * The pretend picker selects each by its label: of the two chips the second, whose neighbour lies on
 * its left, and of the two rows the first. For the row it first picks the day label, whole and well
 * cut, until that is rejected.
 */
export const clippedPicks = clippedNames
	.map((name) => [name, name === 'Filter chip' ? -1 : 0] as const)
	.map(([name, at]) => {
		const label = name === 'Commit row' ? `'+(r.failed.length?'${name}':'Day label')+'` : name;
		return `pick['${name}']=r=>({ids:[lines.filter(s=>s.includes('|${label}|')).at(${at}).split('|')[0]]});`;
	})
	.join('');
