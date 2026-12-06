// @harness-uid u_ot3pysc43q
import type {
	HubIconDef,
	HubIconMatchInput,
	HubIconName,
	HubIconShape,
	HubSidebarIconName
} from './hubIcons.types';

/** Ordered navigation icons for the shared Harness Hub sidebar (0-6 in nav order, 7 for Settings). */
export const hubSidebarIconOrder: readonly HubSidebarIconName[] = [
	'home',
	'tasks',
	'reminders',
	'agents',
	'projects',
	'scheduled',
	'plans',
	'settings'
];

const path = (d: string): HubIconShape => ({ tag: 'path', d });
const rect = (
	[x, y, width, height]: [string, string, string, string],
	rx?: string
): HubIconShape => ({
	tag: 'rect',
	x,
	y,
	width,
	height,
	...(rx ? { rx } : {})
});
const circle = (cx: string, cy: string, r: string, className?: string): HubIconShape => ({
	tag: 'circle',
	cx,
	cy,
	r,
	...(className ? { className } : {})
});

/**
 * The one canonical icon set shared by the Hub design drawer, build plans, build briefs,
 * part judge, and Hub UI components.
 */
export const hubIcons: Record<HubIconName, HubIconDef> = {
	home: {
		viewBox: '0 0 16 16',
		shapes: [path('M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z')]
	},
	tasks: {
		viewBox: '0 0 16 16',
		shapes: [
			rect(['2.5', '3', '3', '10'], '.6'),
			rect(['6.5', '3', '3', '6.5'], '.6'),
			rect(['10.5', '3', '3', '8'], '.6')
		]
	},
	reminders: {
		viewBox: '0 0 16 16',
		shapes: [path('M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z'), path('M6.5 14h3')]
	},
	agents: {
		viewBox: '0 0 16 16',
		shapes: [
			rect(['3', '5', '10', '8'], '2'),
			path('M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01')
		]
	},
	projects: {
		viewBox: '0 0 16 16',
		shapes: [
			path('M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z')
		]
	},
	scheduled: {
		viewBox: '0 0 16 16',
		shapes: [rect(['2.5', '3.5', '11', '10'], '1.5'), path('M2.5 7h11M5.5 2v3M10.5 2v3')]
	},
	plans: {
		viewBox: '0 0 16 16',
		shapes: [path('M4 2.5h5.2L12.5 5.8v7.7H4z'), path('M6.5 8.5h3.5M6.5 11h3.5')]
	},
	settings: {
		viewBox: '0 0 16 16',
		shapes: [
			path('M2.5 5h11M2.5 11h11'),
			circle('6', '5', '1.6', 'sidebar-knob'),
			circle('10.5', '11', '1.6', 'sidebar-knob')
		]
	},
	more: {
		viewBox: '0 0 24 24',
		shapes: [circle('5', '12', '1.8'), circle('12', '12', '1.8'), circle('19', '12', '1.8')]
	},
	laptop: { viewBox: '0 0 24 24', shapes: [rect(['3', '4', '18', '12'], '1'), path('M8 20h8')] },
	bell: {
		viewBox: '0 0 24 24',
		shapes: [path('M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z'), path('M10 20.5a2 2 0 0 0 4 0')]
	},
	login: { viewBox: '0 0 24 24', shapes: [path('M14 4h6v16h-6M10 8l4 4-4 4M14 12H3')] },
	check: { viewBox: '0 0 24 24', shapes: [path('M5 12l5 5 9-10')] },
	clock: { viewBox: '0 0 24 24', shapes: [circle('12', '12', '8'), path('M12 8v4h3')] },
	plus: { viewBox: '0 0 24 24', shapes: [path('M12 5v14M5 12h14')] },
	close: { viewBox: '0 0 24 24', shapes: [path('M5 5l14 14M19 5L5 19')] },
	search: {
		viewBox: '0 0 24 24',
		shapes: [path('M10.5 17a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13zM15.5 15.5L21 21')]
	},
	'chevron-right': { viewBox: '0 0 24 24', shapes: [path('M9 5l7 7-7 7')] },
	'chevron-down': { viewBox: '0 0 24 24', shapes: [path('M5 9l7 7 7-7')] },
	shield: {
		viewBox: '0 0 24 24',
		shapes: [path('M12 3l7.5 3v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6L12 3z')]
	},
	user: { viewBox: '0 0 24 24', shapes: [circle('12', '8', '4'), path('M4 20a8 8 0 0 1 16 0')] }
};

function shapeMarkup(shape: HubIconShape): string {
	if (shape.tag === 'path') return `<path d="${shape.d}" />`;
	if (shape.tag === 'rect') {
		const rx = shape.rx ? ` rx="${shape.rx}"` : '';
		return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}"${rx} />`;
	}
	const cls = shape.className ? ` class="${shape.className}"` : '';
	return `<circle${cls} cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" />`;
}

/** Render one canonical Hub icon as an SVG string with `data-icon="<name>"`. */
export function hubIconSvg(name: HubIconName, className = ''): string {
	const icon = hubIcons[name];
	const cls = className ? ` class="${className}"` : '';
	const body = icon.shapes.map(shapeMarkup).join('');
	return `<svg${cls} data-icon="${name}" viewBox="${icon.viewBox}" aria-hidden="true">${body}</svg>`;
}

const tidyMark = (mark: string) =>
	mark
		.replace(/\s+/g, ' ')
		.replace(/\s*\/\s*>/g, '/>')
		.replace(/>\s+</g, '><')
		.trim()
		.toLowerCase();

const legacySignatures: readonly [HubIconName, RegExp][] = [
	['home', /m3 11l9-8 9 8v10h3z|m2\.5 7\.2 8 2\.6|m3\.5 11l12 4/i],
	['tasks', /m12 4v16|x="2\.5" y="3" width="3" height="10"|x="3\.5" y="4" width="4"/i],
	['reminders', /m6 16v11a6 6 0|m4 10\.5v7a4 4/i],
	['agents', /m12 4v5|m12 4v4|m8 5v2\.8|m12 8v4\.5/i],
	['projects', /m3 6h7l2 2h9v11h3z|m2\.5 4\.2a1 1/i],
	['scheduled', /m4 10h16|m2\.5 7h11m5\.5 2v3/i],
	['plans', /m6 3h9l4 4v14h6z|m4 2\.5h5\.2l12\.5/i],
	['settings', /m4 8h16m4 16h16|m2\.5 5h11m2\.5 11h11|m4 8h10m18 8h2/i],
	['laptop', /m8 20h8/i],
	['login', /m14 4h6v16h-6|m14 4h4a2 2/i],
	['check', /m5 12l5 5 9-10|m5 12\.5l4\.5 4\.5/i],
	['clock', /m12 8v4h3|m12 7\.5v12l3 2/i]
];

const labelToIcon: Readonly<Record<string, HubIconName>> = {
	home: 'home',
	tasks: 'tasks',
	reminders: 'reminders',
	agents: 'agents',
	projects: 'projects',
	scheduled: 'scheduled',
	plans: 'plans',
	settings: 'settings',
	more: 'more'
};

/** Pure: whether a string is one of the canonical Hub icon names. */
export const isHubIconName = (value: string): value is HubIconName =>
	Object.hasOwn(hubIcons, value);

function matchByMark(mark: string): HubIconName | undefined {
	const dataName = /data-icon="([^"]+)"/i.exec(mark)?.[1]?.trim();
	if (dataName && isHubIconName(dataName)) return dataName;
	const clean = tidyMark(mark);
	const legacy = legacySignatures.find(([, pattern]) => pattern.test(clean));
	if (legacy) return legacy[0];
	return (Object.keys(hubIcons) as HubIconName[]).find((name) =>
		clean.includes(tidyMark(hubIcons[name].shapes.map(shapeMarkup).join('')))
	);
}

/** Identify the canonical Hub icon name from `data-icon`, SVG markup, or adjacent nav label. */
export function matchHubIcon(input: HubIconMatchInput): HubIconName | undefined {
	const given = input.name?.trim();
	if (given && isHubIconName(given)) return given;
	const byMark = input.mark ? matchByMark(input.mark) : undefined;
	if (byMark) return byMark;
	const firstWord = input.by?.trim().split(/\s+/)[0]?.toLowerCase();
	return firstWord && Object.hasOwn(labelToIcon, firstWord) ? labelToIcon[firstWord] : undefined;
}

export type { HubIconDef, HubIconMatchInput, HubIconName, HubIconShape, HubSidebarIconName };
