import { expect, it } from 'vitest';
import { reviewedVisualCatalog } from '../src/commands/development-tooling/factory-command/factoryUiVisualCatalog';
import {
	visualChecklist,
	checklistCodePrompt,
	checklistEyePrompt
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';

const home = reviewedVisualCatalog.find((entry) => entry.name === 'Home')!;
const dashboard = home.rows.find((row) => row.part === 'home-dashboard')!;
const frame = home.rows.find((row) => row.part === 'CardFrame')!;

// Both code and eye steps consume this projection. A judge row cannot supply its own checks.
function projected(row = dashboard) {
	const judge = {
		part: row.part,
		target: row.target,
		planSha256: home.planSha256,
		componentChecks: ['Set a fixed card height'],
		appAcceptance: 'passed'
	};
	const result = visualChecklist(home, [judge])['visual checklist']!;
	expect(result.scope).toBe('isolated component');
	expect(result.appAcceptance).toBe('unobserved');
	const { componentChecks, appChecks } = result.rows[0];
	return { component: componentChecks.join(' '), app: appChecks.join(' ') };
}

it('ties square border boxes to the actual grid track at all three widths', () => {
	const { component } = projected();
	expect(component).toContain('4/2/2 columns at 1440/768/390');
	expect(component).toContain('box-sizing: border-box');
	expect(component).toContain('aspect-ratio: 1 / 1');
	expect(component).toMatch(/height follows the actual card width at every breakpoint/i);
	expect(component).toMatch(/no fixed pixel heights.*fixed grid row heights.*width overrides/i);
	expect(component).toMatch(/reject non-square cards at any supplied size/i);
	expect(component).not.toMatch(/271px|190px|Set a fixed card height/);
});

it.each([
	['desktop', 1440, 24],
	['tablet', 768, 20],
	['phone', 390, 15]
] as const)(
	'maps the %s label size to its viewport, with a larger count',
	(device, width, size) => {
		const { component } = projected();
		expect(component).toContain(size + 'px on ' + device + ' (' + width + 'px)');
		expect(component).toMatch(/larger.*counts inline at 1\.15em relative to the label/);
		expect(component).toContain('Show 0');
		expect(component).toMatch(/reject 24px tablet labels or detached counts/i);
	}
);

it('leaves the only visible Home h1 to the shell and requires separate app verification', () => {
	const { app, component } = projected();
	expect(component).toContain('“Your work, at a glance.” once as supporting text');
	expect(component).toMatch(/shell owns the only Home h1.*do not add a page heading/i);
	expect(component).toMatch(/reject an extra heading/i);
	expect(app).toContain('1440×900, 768×1024 and 390×844');
	expect(app).toMatch(
		/assembled app.*exactly one visible Home h1 in the shell and none in the dashboard/
	);
	expect(app).toMatch(/after shell layout.*equal width and height/);
	expect(checklistCodePrompt).toContain('Implement componentChecks');
	expect(checklistEyePrompt).toContain('Check componentChecks');
	expect(checklistEyePrompt).toContain('Keep appChecks unobserved');
});

it('keeps standalone CardFrame free of dashboard geometry and shell obligations', () => {
	const { app, component } = projected(frame);
	expect(component).not.toMatch(/aspect-ratio|20px on tablet|Home h1/);
	expect(app).toContain('not mounted on Home');
});
