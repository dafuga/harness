// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';

export type CalendarBlockBox = {
	timeText: string;
	left: number;
	top: number;
	width: number;
	height: number;
	expectedTopPct: number | null;
};

export type CalendarWeekGeometrySnapshot = {
	trackLeft: number;
	trackWidth: number;
	bodyTop: number;
	bodyHeight: number;
	blocks: CalendarBlockBox[];
};

const HHMM_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;

/** Collect desktop week-grid geometry for [data-calendar-scroll="week-body"]. */
export async function collectCalendarGeometryMetrics(
	page: Page,
	part: string
): Promise<{ calendarWeek: CalendarWeekGeometrySnapshot | null }> {
	const calendarWeek = await page.evaluate((partName) => {
		const root = document.querySelector(`[data-part="${CSS.escape(partName)}"]`) ?? document.body;
		const scroll = root.querySelector('[data-calendar-scroll="week-body"]') as HTMLElement | null;
		if (!scroll) return null;
		const scrollRect = scroll.getBoundingClientRect();
		if (scrollRect.width < 10 || scrollRect.height < 10) return null;
		const body = (scroll.querySelector('.cal-time-body') ?? scroll.firstElementChild ?? scroll) as HTMLElement;
		const bodyRect = body.getBoundingClientRect();
		if (bodyRect.width < 10 || bodyRect.height < 10) return null;
		const hoursCol = body.querySelector('.cal-hours-col') as HTMLElement | null;
		const hoursW = hoursCol ? hoursCol.getBoundingClientRect().width : 0;
		const trackLeft = bodyRect.left + hoursW;
		const trackWidth = Math.max(1, bodyRect.width - hoursW);
		const btns = [...body.querySelectorAll('button.cal-event')].filter((el) => {
			const r = el.getBoundingClientRect();
			return r.width > 1 && r.height > 1;
		});
		const blocks = btns.map((el) => {
			const r = el.getBoundingClientRect();
			const rawPct = el.getAttribute('data-top-pct');
			const parsedPct = rawPct !== null && rawPct.trim() !== '' ? Number(rawPct) : NaN;
			const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
			const m = /(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)(?=$|[^\d])/.exec(txt);
			const fromTime = m ? ((Number(m[1]) * 60 + Number(m[2])) / 1440) * 100 : null;
			return {
				timeText: m ? `${m[1].padStart(2, '0')}:${m[2]}` : txt.slice(0, 24),
				left: r.left,
				top: r.top,
				width: r.width,
				height: r.height,
				expectedTopPct: Number.isFinite(parsedPct) ? parsedPct : fromTime
			};
		});
		return { trackLeft, trackWidth, bodyTop: bodyRect.top, bodyHeight: bodyRect.height, blocks };
	}, part);
	return { calendarWeek };
}

/** Verify desktop week-grid blocks spread across >=3 day columns and sit at their exact hour height (±2%). */
export function auditCalendarGeometryIssues(
	snap: RenderedDomSnapshot,
	spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const cal = snap.calendarWeek;
	if (!cal || snap.viewport.width < 900 || cal.blocks.length < 3) return [];
	if (spec?.state && spec.state !== 'populated') return [];
	const issues: string[] = [];
	const colW = cal.trackWidth / 7;
	const cols = new Set<number>();
	for (const b of cal.blocks) {
		const cx = b.left + b.width / 2;
		const idx = Math.max(0, Math.min(6, Math.floor((cx - cal.trackLeft) / colW)));
		cols.add(idx);
	}
	if (cols.size < 3) {
		issues.push(
			`Calendar week blocks at ${vp} are collapsed into ${cols.size} column(s) instead of at least 3 distinct day columns (flat list instead of 7-column timed grid)`
		);
	}
	for (const b of cal.blocks) {
		if (b.expectedTopPct === null || !HHMM_RE.test(b.timeText)) continue;
		const actualPct = ((b.top - cal.bodyTop) / cal.bodyHeight) * 100;
		if (Math.abs(actualPct - b.expectedTopPct) > 2) {
			issues.push(
				`Calendar block "${b.timeText}" at ${vp} sits at ${actualPct.toFixed(1)}% of week body height instead of ${b.expectedTopPct.toFixed(1)}% (±2% tolerance)`
			);
			break;
		}
	}
	return issues;
}
