import { expect, test } from 'vitest';
import {
	inspectPlanBoard,
	showArtboard
} from '../src/commands/development-tooling/build-command/designPlanArtboard';
import { renderedCropBoxes } from '../src/commands/development-tooling/build-command/designCropCandidates';

/**
 * Reproduces the exact HubScheduledDialog (run-Gg8bGp) layout: a dimmed page sidebar before an open
 * right-hand dialog at 1440x960. Every element in the dialog must keep its 1-based document.body
 * index so the part tester's designLooks() and artboardDrift() observe 0 moved elements.
 */
const dialogOverSidebarHtml = `<!doctype html>
<html>
<head>
<meta name="artboard-size" content="1440x960">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1440px; height: 960px; position: relative; font-family: sans-serif; }
  aside { position: absolute; left: 0; top: 0; width: 220px; height: 960px; opacity: 0.4; }
  nav { position: absolute; left: 12px; top: 62px; width: 195px; height: 325px; }
  section[role="dialog"] { position: absolute; left: 920px; top: 0; width: 520px; height: 960px; background: #fff; }
  header { position: relative; width: 520px; height: 89px; }
  button[aria-label="Close"] { position: absolute; left: 462px; top: 22px; width: 34px; height: 34px; }
</style>
</head>
<body>
  <aside>
    <div><span>Harness Hub</span></div>
    <div><span>Home</span></div>
    <div><span>Tasks</span></div>
    <nav><a href="#">Scheduled</a><a href="#">Projects</a></nav>
  </aside>
  <section role="dialog">
    <header>
      <div><h2>Scheduled tasks</h2><p>6 upcoming</p></div>
      <div><button>Schedule</button><button aria-label="Close">x</button></div>
    </header>
  </section>
</body>
</html>`;

test('renderedCropBoxes preserves document.body element indices for open dialogs with 0 moved elements', async () => {
	await inspectPlanBoard(process.cwd(), '<html></html>', async (page) => {
		await showArtboard(page, dialogOverSidebarHtml);
		const planElements = await renderedCropBoxes(page);
		const bodyElements = await page.evaluate(() =>
			Array.from(globalThis.document.body.querySelectorAll('*')).map((el, i) => {
				const b = el.getBoundingClientRect();
				const x = Math.max(0, Math.floor(b.left));
				const y = Math.max(0, Math.floor(b.top));
				return {
					id: 'e' + (i + 1),
					tag: el.tagName.toLowerCase(),
					label: el.getAttribute('aria-label') ?? '',
					rect: {
						x,
						y,
						width: Math.min(globalThis.innerWidth, Math.ceil(b.right)) - x,
						height: Math.min(globalThis.innerHeight, Math.ceil(b.bottom)) - y
					}
				};
			})
		);
		const byId = new Map(bodyElements.map((el) => [el.id, el]));
		// Background sidebar elements stay excluded from the dialog picker list.
		expect(planElements.some((el) => el.tag === 'aside' || el.tag === 'nav')).toBe(false);
		const closeButton = planElements.find((el) => el.label === 'Close');
		expect(closeButton).toBeDefined();
		const bodyClose = bodyElements.find((el) => el.label === 'Close')!;
		expect(closeButton?.id).toBe(bodyClose.id);
		expect(closeButton?.rect).toEqual({ x: 1382, y: 22, width: 34, height: 34 });
		// Zero moved elements when checked against document.body element numbering (partLook.ts designLooks).
		const same = (a: typeof bodyClose.rect, b: typeof bodyClose.rect) =>
			a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
		const moved = planElements
			.filter((el) => el.id.startsWith('e'))
			.filter((el) => {
				const seen = byId.get(el.id);
				return seen?.tag !== el.tag || !same(seen.rect, el.rect);
			});
		expect(moved).toEqual([]);
	});
}, 60000);
