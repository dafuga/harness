import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildEyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeGuidance';
import {
	buildJudgeVisionPromptSection,
	collectJudgeImagesFromFacts
} from '../src/commands/development-tooling/factory-command/factoryRunUiJudgeImages';

const SCV_DIR = path.join(process.cwd(), 'output/ember/opus/builds/111515/SourceCodeView/part-hFwdob');

describe('build eye-review clipped-text rule on 111515/SourceCodeView pictures', () => {
	it('attaches all 3 SourceCodeView full-page pictures and includes the cut-off text without visible scroll rule', () => {
		const facts: Record<string, unknown> = {
			'part-tester-results': [
				{
					part: 'SourceCodeView',
					screenshots: [
						{ viewport: 'desktop', state: 'populated', fullPagePath: path.join(SCV_DIR, '1440-full.png'), width: 1440, height: 900 },
						{ viewport: 'tablet', state: 'populated', fullPagePath: path.join(SCV_DIR, '768-full.png'), width: 768, height: 1024 },
						{ viewport: 'phone', state: 'populated', fullPagePath: path.join(SCV_DIR, '390-full.png'), width: 390, height: 844 }
					]
				}
			]
		};
		const collected = collectJudgeImagesFromFacts(facts);
		expect(collected.images.filter((i) => i.part === 'SourceCodeView' && i.state === 'populated')).toHaveLength(3);

		const visionPrompt = buildJudgeVisionPromptSection(collected.images, collected.layoutHints);
		expect(visionPrompt).toContain('text or code cut off at the edge without a visible way to scroll');
		expect(visionPrompt).toContain('1440-full.png');
		expect(visionPrompt).toContain('768-full.png');
		expect(visionPrompt).toContain('390-full.png');

		const guidance = buildEyeReviewGuidance('test-part-and-eye-review', facts);
		expect(guidance).toContain('text or code cut off at the edge without a visible way to scroll = finding');
	});
});
