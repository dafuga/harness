import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { buildEyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeGuidance';
import {
	buildJudgeVisionPromptSection,
	collectJudgeImagesFromFacts
} from '../src/commands/development-tooling/factory-command/factoryRunUiJudgeImages';

// Tiny synthetic 1x1 PNG (invented pixel, safe for public repo and clean checkouts).
const TINY_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
	'base64'
);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eye-clipped-'));
afterAll(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('build eye-review clipped-text rule on self-contained screenshots', () => {
	it('attaches all 3 full-page pictures and includes the cut-off text without visible scroll rule', () => {
		const desk = path.join(tmpDir, '1440-full.png');
		const tab = path.join(tmpDir, '768-full.png');
		const ph = path.join(tmpDir, '390-full.png');
		fs.writeFileSync(desk, TINY_PNG);
		fs.writeFileSync(tab, TINY_PNG);
		fs.writeFileSync(ph, TINY_PNG);

		const facts: Record<string, unknown> = {
			'part-tester-results': [
				{
					part: 'SourceCodeView',
					screenshots: [
						{ viewport: 'desktop', state: 'populated', fullPagePath: desk, width: 1440, height: 900 },
						{ viewport: 'tablet', state: 'populated', fullPagePath: tab, width: 768, height: 1024 },
						{ viewport: 'phone', state: 'populated', fullPagePath: ph, width: 390, height: 844 }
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
