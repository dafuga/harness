// @harness-uid u_kw7hf3onif
import { stripOutermostPageWrapperLayout } from './uiWiringPageWrapperLayout';
import type { NormalizablePlan } from './uiWiringReplayNormalize.types';

type DesignViewport = { viewport: string; html: string; css: string };

const TASKS_FILTER_BAR =
	'<div class="ny-filters" role="group" aria-label="Filter tasks by status"><button id="pg-filter-all" type="button" aria-pressed="true">All</button><button id="pg-filter-in-progress" type="button" aria-pressed="false">In progress</button><button id="pg-filter-blocked" type="button" aria-pressed="false">Blocked</button><button id="pg-filter-done" type="button" aria-pressed="false">Done</button></div>';

const FEEDBACK_PHONE_MARKER = '/* feedback-trigger-phone-640 */';
const FEEDBACK_PHONE_CSS =
	'\n.shot img { object-fit: contain; object-position: top center; width: 100%; height: auto; display: block; }\n.badge, .shot-badge { white-space: nowrap; }\n@media (max-width: 640px) { button.trigger, button.topbar-trigger { width: 44px; height: 44px; min-width: 44px; min-height: 44px; padding: 0; justify-content: center; gap: 0; } button.trigger > span:not(.mark), button.topbar-trigger > span:not(.mark) { display: none; } section.sheet, [role="dialog"] { position: fixed; inset: auto 16px 16px 16px; width: calc(100vw - 32px); max-width: calc(100vw - 32px); max-height: calc(100dvh - 32px); display: flex; flex-direction: column; z-index: 60; } section.sheet .sheet-body, [role="dialog"] .sheet-body { overflow-y: auto; flex: 1 1 auto; min-height: 0; } section.sheet .actions, [role="dialog"] .actions { flex-shrink: 0; } }';

function mapDesign(
	design: DesignViewport[],
	fn: (vp: DesignViewport) => DesignViewport
): { design: DesignViewport[]; changed: boolean } {
	let changed = false;
	const next = design.map((vp) => {
		const updated = fn(vp);
		if (updated.html !== vp.html || updated.css !== vp.css) changed = true;
		return updated;
	});
	return { design: next, changed };
}

function normalizeTargetDesign(
	target: string,
	design: DesignViewport[],
	pageComp: string | undefined
): { design: DesignViewport[]; changed: boolean } {
	if (target === 'HubTasksPage' && pageComp) {
		return mapDesign(design, (vp) =>
			vp.html.includes('pg-filter-blocked')
				? vp
				: { ...vp, html: vp.html.replace(/<ul\b[^>]*class=["'][^"']*ny-grid/i, `${TASKS_FILTER_BAR}$&`) }
		);
	}
	if (target === 'ProjectFactoryDetail') {
		return mapDesign(design, (vp) => ({
			...vp,
			html: vp.html
				.replace(/Reads the tasks for a project[^<]*/gi, 'Builds a planned part from its approved design and wiring plan, checks every rule, and records the verification result.')
				.replace(/[^.<>]*to produce the task list[^.<>]*\.?/gi, 'What runs, in order.')
				.replace(/How this factory behaves when sample data is used for preview\.?/gi, 'How this factory behaves with sample data.')
				.replace(/[^.<>]*sample tasks[^.<>]*\.?/gi, 'In mock mode the same steps run on sample data, so the result can be checked without live data.')
				.replace(/\s*Switch to live data to read the project tasks\.?/gi, '')
		}));
	}
	if (target === 'ProjectComponentDetail') {
		return mapDesign(design, (vp) => ({
			...vp,
			html: vp.html
				.replace(/The card destination[^<]*/gi, 'Output description from part.outputs.')
				.replace(/The card still renders[^<]*/gi, 'Declared error handling from part.errors.')
		}));
	}
	if (target === 'FeedbackWidget') {
		return mapDesign(design, (vp) => ({
			...vp,
			html: vp.html.replace(
				/(<button\b[^>]*class=(["'])[^"']*(?:trigger|topbar-trigger)[^"']*\2[^>]*?)\baria-label=(["'])[^"']*\3/gi,
				'$1aria-label="Feedback"'
			),
			css: vp.css.includes(FEEDBACK_PHONE_MARKER) ? vp.css : `${vp.css}\n${FEEDBACK_PHONE_MARKER}${FEEDBACK_PHONE_CSS}`
		}));
	}
	if (target === 'ChiefOfStaffWidget') {
		return mapDesign(design, (vp) => ({
			...vp,
			html: vp.html.replace(
				/<section\s+class=(["'])cos-widget\1(?![^>]*\brole=)/gi,
				'<section class=$1cos-widget$1 role="dialog"'
			)
		}));
	}
	return { design, changed: false };
}

export function normalizePlanDesign<T extends NormalizablePlan>(
	plan: T,
	pageComp: string | undefined
): { plan: T; changed: boolean } {
	if (!Array.isArray(plan.design)) return { plan, changed: false };
	const targetRes = normalizeTargetDesign(plan.target, plan.design, pageComp);
	let design = targetRes.design;
	let changed = targetRes.changed;
	if (plan.kind !== 'component') {
		const stripped = mapDesign(design, (vp) => {
			const { html, css } = stripOutermostPageWrapperLayout(vp.html, vp.css, plan.target);
			return { ...vp, html, css };
		});
		design = stripped.design;
		changed = changed || stripped.changed;
	}
	return changed ? { plan: { ...plan, design }, changed: true } : { plan, changed: false };
}
