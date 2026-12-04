const icon = '<svg viewBox="0 0 16 16"><path d="M2 2v12"/></svg>';

/**
 * The two shapes the plans of PR #829 measure otherwise than a bare box reading: a painted pill
 * that holds one label beside an icon (the Paused badge of HubScheduledDialog), and a nav item
 * whose label is a span beside an icon (Home in HubHomePage). Every box is fixed in the style
 * sheet, so no font moves what the plan stores.
 */
export const pillArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>body { margin: 0; font: 12px/16px sans-serif; color: #0d1a26; }
.pill, .nav { position: absolute; left: 20px; display: flex; align-items: center; gap: 6px;
box-sizing: border-box; padding: 4px 9px; border: 1px solid #a9b1bb; background: #ffffff; color: inherit; }
.pill { top: 20px; width: 87px; height: 25px; border-radius: 999px; }
.nav { top: 60px; width: 195px; height: 37px; border-radius: 8px; text-decoration: none; }
svg { width: 13px; height: 13px; flex: none; }</style></head>
<body><span class="pill">${icon}Paused</span><a class="nav" href="#home">${icon}<span>Home</span></a></body></html>`;

const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const element = (id: string, parent: string, tag: string, text: string) => ({
	...{ id, parent, tag, text },
	...{ role: '', label: '' }
});

/**
 * That artboard as the plan measures it (designCropCandidates.ts of PR #829): the label of a pill
 * is stored with the pill's box, the text run "Paused" (t1) and the span "Home" (e7) alike. An
 * older reading gave the run 49,25 41x15 and the span 49,70 33x17, and called both moved.
 */
export const pillElements = [
	{ ...element('e1', '-', 'span', 'Paused'), rect: at(20, 20, 87, 25) },
	{ ...element('t1', 'e1', 'text', 'Paused'), rect: at(20, 20, 87, 25) },
	{ ...element('e2', 'e1', 'svg', ''), rect: at(30, 26, 13, 13) },
	{ ...element('e4', '-', 'a', ''), rect: at(20, 60, 195, 37) },
	{ ...element('e5', 'e4', 'svg', ''), rect: at(30, 72, 13, 13) },
	{ ...element('e7', 'e4', 'span', 'Home'), rect: at(20, 60, 195, 37) }
];

/** The sheet the shared look fixture plans: the badge and the nav item, each cropped at itself. */
export const pillSheet = {
	...{ desktop: pillArtboard, phone: pillArtboard },
	visual: [
		{ name: 'HubListDetailPage', elementIds: [] },
		{ name: 'Nav item', elementIds: ['e4'] },
		{ name: 'Paused badge', elementIds: ['e1'] }
	],
	...{ main: ['Nav item', 'Paused badge'], shared: [] as string[][] }
};

/** A light theme with a token for each of the artboard's three colours. */
export const pillTheme =
	'--hx-fixture-ink: #0d1a26; --hx-fixture-line: #a9b1bb; --hx-fixture-fill: #ffffff;';
