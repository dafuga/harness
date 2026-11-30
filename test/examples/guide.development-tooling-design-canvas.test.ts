import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { designCanvasGuide } from '../../src/guides/development-tooling/designCanvas';

test('Document canvas creation, review and attachment workflow.', () => {
	const stepsText = designCanvasGuide.steps.join('\n');
	const rulesText = designCanvasGuide.rules.join('\n');

	expect(designCanvasGuide.topic).toBe('design');
	expect(stepsText).toContain('harness design list');
	expect(stepsText).toContain('harness design new');
	expect(stepsText).toContain('harness design add');
	expect(stepsText).toContain('harness design update');
	expect(stepsText).toContain('harness design render');
	expect(stepsText).toContain('harness design attach');
	expect(stepsText).toContain('PNGs in output/designs/<canvas>/');
	expect(stepsText).toContain('pull request');
	expect(stepsText).toContain('/projects/<id>/designs/<canvas>?branch=<branch>');
	expect(stepsText).toContain('--item <tracker id>');

	expect(rulesText).toContain('self-contained');
	expect(rulesText).toContain('<meta name="artboard-size" content="WIDTHxHEIGHT">');
	expect(rulesText).toContain(
		'No script, link, frame, object, form, refresh, event handler or external file'
	);

	const output = {
		topic: designCanvasGuide.topic,
		summary: designCanvasGuide.summary,
		steps: designCanvasGuide.steps,
		rules: designCanvasGuide.rules,
		antiPatterns: designCanvasGuide.antiPatterns,
		contains: designCanvasGuide.contains,
		exampleCommands: designCanvasGuide.exampleCommands
	};

	recordExampleCases(
		{
			unitId: 'guide.development-tooling-design-canvas',
			symbol: 'designCanvasGuide',
			state: 'guide-contract',
			evidence: 'examples-cases',
			file: 'guide-contract.json'
		},
		[
			{
				name: 'documents design canvas creation, review and attachment workflow',
				input: {},
				output
			}
		]
	);
});
