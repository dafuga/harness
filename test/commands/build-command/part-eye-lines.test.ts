import { describe, expect, test } from 'vitest';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { partJudgeArgv } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import {
	buildEyeModel,
	eyeModelChoice
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeModel';
import {
	eyePrompt,
	readEyeAnswer
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyePrompt';
import { EyeAnswerError } from '../../../src/commands/development-tooling/build-command/part-tester/EyeAnswerError';
import { settleEyeReview } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import {
	partReportLines,
	partReportSummary
} from '../../../src/commands/development-tooling/build-command/part-tester/partReport';
import type { EyeReview } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import { receiptFixture } from './buildTaskFixture';
import { failed, real, strictRows, tierOne, tooStrict } from './partEyeFixture';

const by = { model: 'claude-sonnet-5-5', effort: 'high', key: 'ab'.repeat(32) };
const fixedLine =
	'The rows and the tester were fixed before this task started and cannot be changed: change the part.';

/** A tier-1 fail as the eye review settled it. */
function settled(answer: { verdict: string; reason: string; realRows: number[] }, more = {}) {
	const report = tierOne();
	const verdict = answer.verdict as EyeReview['verdict'];
	const said = { verdict, reason: answer.reason, real: answer.realRows };
	settleEyeReview(report, said, { ...by, ...more });
	return report;
}

describe('the verdict a worker reads after the eye review', () => {
	test('TOO STRICT: a pass, with each tolerated tier-1 row printed as a note', () => {
		const lines = partReportLines(settled(tooStrict));
		expect(lines[0]).toBe(
			'PART TESTER PASS: Touch ID confirm button (1 rows), 2 tier-1 rows tolerated by eye review'
		);
		expect(lines).toContain(
			'note: PASS, tolerated by eye review: e212 [look 1440x960] expected: the icon (e212) drawn as the design has it; seen: another icon'
		);
		expect(lines.filter((line) => line.startsWith('note: PASS, tolerated'))).toHaveLength(2);
		expect(lines.at(-1)).toBe(
			`eye review TOO STRICT (claude-sonnet-5-5 high): ${tooStrict.reason}`
		);
		expect(lines).not.toContain(fixedLine);
	});

	test('REAL: the fail, its real rows and the reason the retry is to act on', () => {
		const lines = partReportLines(settled(real(2), { model: 'claude-opus-5-5' }));
		expect(lines[0]).toBe('PART TESTER FAIL: Touch ID confirm button (1 failed check on 1 rows)');
		expect(lines[1]).toMatch(/^- shared-5\.png \[picture 1440x960\] expected: /);
		expect(lines).toContain(
			'note: tolerated by eye review: e212 [look 1440x960] expected: the icon (e212) drawn as the design has it; seen: another icon'
		);
		expect(lines.slice(-2)).toEqual([
			`eye review REAL (claude-opus-5-5 high): ${real().reason}`,
			fixedLine
		]);
	});

	test('the fake and a kept answer are named in the line', () => {
		const mock = partReportLines(settled(tooStrict, { mock: true, model: 'mock' }));
		expect(mock.at(-1)).toBe(
			`eye review MOCK TOO STRICT (fake reviewer, no model called): ${tooStrict.reason}`
		);
		const kept = partReportLines(settled(tooStrict, { cached: true, costUsd: 0 }));
		expect(kept.at(-1)).toContain('eye review TOO STRICT (claude-sonnet-5-5 high, kept answer): ');
	});

	test('a tier-1 verdict the eye review never saw reads as before', () => {
		expect(partReportLines(tierOne([]))).toEqual([
			'PART TESTER PASS: Touch ID confirm button (1 rows)'
		]);
		const lines = partReportLines(tierOne([failed('swap')]));
		expect(lines).toHaveLength(3);
		expect(lines.join('\n')).not.toContain('eye review');
	});
});

describe('the receipt line after the eye review', () => {
	test('TOO STRICT says the pass was tolerated, and why', () => {
		expect(partReportSummary(settled(tooStrict))).toBe(
			`1 rows seen; PASS, tolerated by eye review: 2 tier-1 rows (${tooStrict.reason})`
		);
	});

	test('REAL gives the first real row and the reason', () => {
		const summary = partReportSummary(settled(real(2)));
		expect(summary).toMatch(/^shared-5\.png expected .*; seen 12% without one/);
		expect(summary.endsWith(`; eye review REAL: ${real().reason}`)).toBe(true);
	});

	test('no eye review: the line is the tier-1 one', () => {
		expect(partReportSummary(tierOne([]))).toBe('1 rows seen');
	});
});

describe('what the reviewer is told', () => {
	const prompt = eyePrompt();
	const shown = eyePrompt(strictRows());

	test('REAL and TOO STRICT are defined in the owner’s words', () => {
		for (const word of [
			...['wrong content', 'text', 'missing box', 'border', 'wrong header'],
			...['clipped', 'wrapped', 'clearly different colour', 'wrong order'],
			...['missing or extra element', 'clearly different size', 'shape']
		])
			expect(prompt).toContain(word);
		for (const word of [
			...['looks the same to a person', 'few-px', 'offset', 'antialias', 'font rendering'],
			...['near-identical colour', 'one font-weight step']
		])
			expect(prompt).toContain(word);
		expect(prompt.indexOf('REAL')).toBeLessThan(prompt.indexOf('TOO STRICT'));
		expect(shown.startsWith(prompt.split('\n').slice(0, 3).join('\n'))).toBe(true);
	});

	test('it judges blind at normal viewing size: no tier-1 row is shown by default', () => {
		for (const word of ['normal viewing size', 'Do not zoom', 'only find by enlarging'])
			expect(prompt).toContain(word);
		for (const word of ['Failed rows', 'e212', 'another icon', '[look', 'shared-5.png', 'tester'])
			expect(prompt).not.toContain(word);
	});

	test('asked to, the failed rows are numbered, each with its check, expected and seen', () => {
		expect(shown).toContain(
			'1. [look 1440x960] e212 expected: the icon (e212) drawn as the design has it; seen: another icon'
		);
		expect(shown).toContain('2. [picture 1440x960] shared-5.png expected: ');
		expect(shown).not.toContain('3. [');
		expect(shown).toContain('normal viewing size');
	});
});

describe('the reviewer model', () => {
	test('always uses Haiku at max effort', () => {
		expect(eyeModelChoice({})).toEqual({ model: 'claude-haiku-5-5', effort: 'max' });
		expect(eyeModelChoice({ model: 'haiku' })).toEqual({
			model: 'claude-haiku-5-5',
			effort: 'max'
		});
		expect(eyeModelChoice({ model: 'claude-haiku-5-5:max' })).toEqual({
			model: 'claude-haiku-5-5',
			effort: 'max'
		});
	});

	test('a disputed review stays on Haiku max and refuses escalation to other models', () => {
		expect(eyeModelChoice({ disputed: true })).toEqual({
			model: 'claude-haiku-5-5',
			effort: 'max'
		});
		expect(eyeModelChoice({ disputed: 'haiku' })).toEqual({
			model: 'claude-haiku-5-5',
			effort: 'max'
		});
		expect(() => eyeModelChoice({ disputed: 'opus' })).toThrow(/claude-haiku-5-5:max/);
		expect(() => eyeModelChoice({ disputed: 'fable' })).toThrow(/claude-haiku-5-5:max/);
	});

	test('any non-Haiku or lower-effort reviewer model is refused', () => {
		expect(() => eyeModelChoice({ model: 'claude-sonnet-5-5:high' })).toThrow(
			/claude-haiku-5-5:max/
		);
		expect(() => eyeModelChoice({ model: 'claude-haiku-5-5:medium' })).toThrow(
			/claude-haiku-5-5:max/
		);
		expect(() => eyeModelChoice({ model: 'gpt-6.2-sol' })).toThrow(/claude-haiku-5-5:max/);
		expect(() => eyeModelChoice({ model: 'sonnet-9' })).toThrow(/claude-haiku-5-5:max/);
	});
});

describe('the reviewer model of a build', () => {
	const judge = { rows: 'plan/part-rows.json', hash: 'ab12'.repeat(16), out: '/builds/out' };

	test('the build passes its choice to every part check, and keeps it in the receipt', () => {
		const build = { ...receiptFixture().taskBuild!, eyeModel: 'claude-opus-5-5:high' };
		const argv = partJudgeArgv(build, build.parts[0], judge);
		expect(argv.slice(argv.indexOf('--eye-model')).slice(0, 2)).toEqual([
			'--eye-model',
			'claude-opus-5-5:high'
		]);
		expect(taskBuildSchema.parse(build).eyeModel).toBe('claude-opus-5-5:high');
	});

	test('the build lets each part check take two blind looks at parts that pass', () => {
		const build = { ...receiptFixture().taskBuild!, eyeModel: 'claude-haiku-5-5:max' };
		const argv = partJudgeArgv(build, build.parts[0], judge);
		expect(argv.slice(argv.indexOf('--eye-pass')).slice(0, 2)).toEqual(['--eye-pass', '2']);
		const none = receiptFixture().taskBuild!;
		expect(partJudgeArgv(none, none.parts[0], judge)).not.toContain('--eye-pass');
	});

	test('a build kept before the eye review names none: its parts stay tier 1 alone', () => {
		const build = receiptFixture().taskBuild!;
		expect(partJudgeArgv(build, build.parts[0], judge)).not.toContain('--eye-model');
	});

	test('a new build always reviews with Haiku at max effort', () => {
		expect(buildEyeModel()).toBe('claude-haiku-5-5:max');
		expect(coderOptions({}).eyeModel).toBe('claude-haiku-5-5:max');
		expect(coderOptions({ eyeModel: 'haiku' }).eyeModel).toBe('claude-haiku-5-5:max');
		expect(coderOptions({ eyeModel: 'claude-haiku-5-5:max' }).eyeModel).toBe(
			'claude-haiku-5-5:max'
		);
		expect(() => coderOptions({ eyeModel: 'fable' })).toThrow(
			/--eye-model: .*claude-haiku-5-5:max/
		);
		expect(() => coderOptions({ eyeModel: 'gpt-6.2-sol' })).toThrow(
			/--eye-model: .*claude-haiku-5-5:max/
		);
	});
});

describe('reading the reviewer reply', () => {
	test('an unusable reply throws the named answer error with its reason', () => {
		const tooStrictWithRows = { verdict: 'too-strict', reason: 'looks the same', realRows: [1] };
		expect(() => readEyeAnswer({ verdict: 'maybe' })).toThrow(EyeAnswerError);
		expect(() => readEyeAnswer(tooStrictWithRows, 2)).toThrow(/too strict and names real rows/);
		expect(() =>
			readEyeAnswer({ verdict: 'real', reason: 'the badge is wider', realRows: [3] }, 2)
		).toThrow(/names row 3 of 2 failed rows/);
	});
});
