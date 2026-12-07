import { describe, expect, test } from 'vitest';
import {
	partReportLines,
	sectionsLine
} from '../../../src/commands/development-tooling/build-command/part-tester/partReport';
import { bothThemes } from '../../../src/commands/development-tooling/build-command/part-tester/partThemes';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

const box = { x: 0, y: 0, width: 91, height: 30 };
const report = (more: Partial<PartReport>): PartReport => ({
	...{ part: 'StatusFilterChip', kind: 'component', target: 'Chip.svelte', verdict: 'pass' },
	...{ rows: 3, failures: [], notes: [], screenshots: [] },
	...more
});
const row = { row: 'e1', check: 'style', viewport: '1440x960', expected: 'no border', seen: '1px' };
const sections = (flagged: boolean): PartReport['sections'] => ({
	...{ source: 'plan', at: { x: 4, y: 4 }, flagged: flagged ? ['Show done'] : [] },
	scores: [
		{ name: 'Show done', box, score: flagged ? 0.188 : 0.02, flagged },
		{ name: 'surround', box, score: 0, flagged: false }
	]
});

describe('the section-level look in a part verdict', () => {
	test('is said beside the tier-1 rows and the eye review, part by part', () => {
		const failed = report({ verdict: 'fail', failures: [row] as PartReport['failures'] });
		expect(sectionsLine({ ...failed, sections: sections(true) })).toEqual([
			'sections (plan, 2) differ: Show done 19% | tier 1 fail | eye not run'
		]);
		// A row the eye review excused still failed tier 1: the three verdicts stay apart.
		const excused = report({
			tolerated: [row] as PartReport['tolerated'],
			eyeReview: { verdict: 'too-strict', reason: 'looks alike' } as PartReport['eyeReview'],
			sections: sections(false)
		});
		expect(sectionsLine(excused)).toEqual([
			'sections (plan, 2) none differs | tier 1 fail | eye too-strict'
		]);
		expect(partReportLines(excused)).toContain(sectionsLine(excused)[0]);
	});

	test('the dark theme keeps its own sections beside the light ones', () => {
		const light = report({ sections: sections(false) });
		const both = bothThemes(light, report({ sections: sections(true) }));
		expect(both.sections).toEqual(sections(false));
		expect(both.darkSections).toEqual(sections(true));
		expect(sectionsLine(both)).toEqual([
			'sections (plan, 2) none differs; dark differ: Show done 19% | tier 1 pass | eye not run'
		]);
		// A part judged in the light theme alone, or dark without the look, names no dark sections.
		expect(bothThemes(light, report({})).darkSections).toBeUndefined();
		expect(sectionsLine(bothThemes(light))[0]).not.toContain('dark');
	});

	test('a verdict without the section look says nothing of it', () => {
		expect(sectionsLine(report({}))).toEqual([]);
		expect(partReportLines(report({})).join('\n')).not.toContain('sections');
	});
});
