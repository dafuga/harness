import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { uiDesignGuide } from '../../src/guides/development-tooling/uiDesign';
import {
	uiDesignAntiPatterns,
	uiDesignPatternRules
} from '../../src/templates/development-tooling/uiDesignGuidance';

test('The design guide publishes its instructions and examples', () => {
	expect(uiDesignGuide.topic).toBe('ui-design');
	expect(uiDesignGuide.steps).toHaveLength(6);
	expect(uiDesignGuide.rules).toBe(uiDesignPatternRules);
	expect(uiDesignGuide.antiPatterns).toBe(uiDesignAntiPatterns);
	expect(uiDesignGuide.exampleCommands).toEqual(['harness info ui-design', 'harness audit .']);

	recordExampleCases(
		{
			unitId: 'guide.development-tooling-ui-design',
			symbol: 'uiDesignGuide',
			state: 'registered-guide',
			evidence: 'examples-cases',
			file: 'registered-guide.json'
		},
		[
			{
				name: 'publishes UI design guidance, rules, anti-patterns, and example commands',
				input: {},
				output: {
					topic: uiDesignGuide.topic,
					summary: uiDesignGuide.summary,
					stepCount: uiDesignGuide.steps.length,
					ruleCount: uiDesignGuide.rules.length,
					antiPatternCount: uiDesignGuide.antiPatterns.length,
					exampleCommands: uiDesignGuide.exampleCommands
				}
			}
		]
	);
});
