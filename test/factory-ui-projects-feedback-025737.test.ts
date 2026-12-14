import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coverage, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

describe('Projects 025737 PageHeading gap & list scroll-box guard + FeedbackWidget 025854 local-input coverage', () => {
	it('accepts .projects-container gap:24px on Projects 025737 rejected/1 and refuses .projects-grid max-height + overflow-y scroll-box', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/025737/Projects/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
		const pPage = 'packages/reports/src/built/pages/HubProjectsPage.svelte';
		const pCard = 'packages/reports/src/built/components/ProjectCard.svelte';
		const pageSrc = readFileSync(join(ROOT, `output/ember/opus/builds/025737/Projects/rejected/1/${pPage}`), 'utf8');
		const cardSrc = readFileSync(join(ROOT, `output/ember/opus/builds/025737/Projects/rejected/1/${pCard}`), 'utf8');

		const issues = verifyUi(
			plan,
			JSON.stringify({ files: [{ path: pPage, content: pageSrc }, { path: pCard, content: cardSrc }] }),
			undefined,
			undefined,
			reused
		);
		expect(issues.some((i) => i.includes('>=16px vertical spacing'))).toBe(false);
		expect(issues.some((i) => i.includes('.projects-grid') && i.includes('inner scroll box'))).toBe(true);

		const cleanPageSrc = pageSrc.replace('overflow-y:auto;max-height:1400px;', '');
		const cleanIssues = verifyUi(
			plan,
			JSON.stringify({ files: [{ path: pPage, content: cleanPageSrc }, { path: pCard, content: cardSrc }] }),
			undefined,
			undefined,
			reused
		);
		expect(cleanIssues).toEqual([]);
	});

	it('covers FeedbackWidget textarea#feedback-note design field via ui-local action onNoteChange in coverage()', () => {
		const comp = 'packages/reports/src/built/components/FeedbackWidget.svelte';
		const inventory = [
			{ kind: 'field' as const, selector: 'textarea#feedback-note', label: 'textarea#feedback-note' },
			{ kind: 'action' as const, selector: 'textarea#feedback-note', label: 'Note' },
			{ kind: 'action' as const, selector: 'button#fb-send', label: 'Send' }
		];
		const bindings = [
			{ kind: 'action' as const, selector: 'textarea#feedback-note', label: 'Note', component: comp, prop: 'onNoteChange', factory: 'ui-local', step: 'onNoteChange', port: 'onNoteChange', apiRequest: 'local only' },
			{ kind: 'action' as const, selector: 'button#fb-send', label: 'Send', component: comp, prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback' }
		];
		const states = uiStates.map((name) =>
			name === 'populated' ? { name, when: 'open', shows: 'form' } : { name, notApplicable: 'covered' }
		);
		const issues: string[] = [];
		coverage(inventory, { bindings, states }, issues);
		expect(issues).toEqual([]);
	});
});
