import { describe, expect, it } from 'vitest';
import {
	CALENDAR_WEEK_SCROLL_ATTR,
	checkPageRootStaticCss
} from '../src/commands/development-tooling/factory-command/uiWiringSourceCss';

describe('ScheduledCalendar narrow week-body scroll exception (every other inner scroll box stays red)', () => {
	const baseCss = 'main { margin: 0; padding: 0; display: flex; flex-direction: column; gap: 24px; }';

	it('allows exactly ONE data-calendar-scroll="week-body" scroll container inside ScheduledCalendar / HubScheduledPage', () => {
		const src = `<main data-part="ScheduledCalendar"><div class="day-headings">Mon Tue</div><div class="week-grid" ${CALENDAR_WEEK_SCROLL_ATTR}></div></main>`;
		const css = `${baseCss}\n.week-grid { max-height: 540px; overflow-y: auto; }`;
		const issues: string[] = [];
		checkPageRootStaticCss(css, src, issues, 'packages/reports/src/built/components/ScheduledCalendar.svelte');
		expect(issues).toEqual([]);
	});

	it('refuses a second scroll box or duplicate data-calendar-scroll="week-body" inside ScheduledCalendar', () => {
		const twoMarked = `<main data-part="ScheduledCalendar"><div class="week-grid" ${CALENDAR_WEEK_SCROLL_ATTR}></div><div class="week-grid" ${CALENDAR_WEEK_SCROLL_ATTR}></div></main>`;
		const css = `${baseCss}\n.week-grid { max-height: 540px; overflow-y: auto; }`;
		const issues1: string[] = [];
		checkPageRootStaticCss(css, twoMarked, issues1, 'packages/reports/src/built/components/ScheduledCalendar.svelte');
		expect(issues1.some((i) => i.includes('inner scroll box inside page'))).toBe(true);

		const extraList = `<main data-part="ScheduledCalendar"><div class="week-grid" ${CALENDAR_WEEK_SCROLL_ATTR}></div><ul class="runs-list"></ul></main>`;
		const css2 = `${baseCss}\n.week-grid { max-height: 540px; overflow-y: auto; }\n.runs-list { max-height: 300px; overflow-y: auto; }`;
		const issues2: string[] = [];
		checkPageRootStaticCss(css2, extraList, issues2, 'packages/reports/src/built/components/ScheduledCalendar.svelte');
		expect(issues2).toHaveLength(1);
		expect(issues2[0]).toContain('.runs-list');
	});

	it('refuses inner scroll boxes on every other page even if they copy data-calendar-scroll="week-body"', () => {
		const spoofed = `<main data-part="HubProjectsPage"><div class="projects-grid" ${CALENDAR_WEEK_SCROLL_ATTR}></div></main>`;
		const css = `${baseCss}\n.projects-grid { max-height: 600px; overflow-y: auto; }`;
		const issues: string[] = [];
		checkPageRootStaticCss(css, spoofed, issues, 'packages/reports/src/built/pages/HubProjectsPage.svelte');
		expect(issues.some((i) => i.includes('inner scroll box inside page'))).toBe(true);
	});
});
