// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eyePairPrompt, eyeRowLines, readEyeAnswer } from './partEyePrompt';
import type { EyeAnswer, EyeBy, EyePair } from './partEyeReview.types';

/**
 * Pure: the key a review is kept under: one hash over the design crop's bytes, the built
 * picture's bytes, both as the reviewer is shown them (a layout's slot covered), every failed
 * row, the instruction the reviewer is given (blind, or with the rows; with the slot rule for a
 * covered slot), and the reviewing model with its effort. Each is hashed with its length, so no byte
 * counts for its neighbour. A different built picture, row, instruction or model is a
 * different key: a kept verdict is never reused for it.
 */
export function eyeReviewKey(
	pair: EyePair,
	{ model, effort, rows }: Pick<EyeBy, 'model' | 'effort' | 'rows'>
) {
	const hash = createHash('sha256');
	const asked = [eyeRowLines(pair.rows).join('\n'), eyePairPrompt(pair, rows)];
	for (const part of [pair.design, pair.built, ...asked, `${model}:${effort}`]) {
		const bytes = Buffer.from(part);
		hash.update(`${bytes.length}\0`).update(bytes);
	}
	return hash.digest('hex');
}

const file = (folder: string, key: string) => join(folder, `${key}.json`);

/**
 * The answer kept under a key, read as strictly as a fresh one; nothing when no folder is
 * given, no file is there, or the file is not a sound answer: the review is then run again.
 */
export async function keptEyeAnswer(
	folder: string | undefined,
	key: string,
	shown?: number
): Promise<EyeAnswer | undefined> {
	if (!folder) return undefined;
	try {
		const kept = JSON.parse(await readFile(file(folder, key), 'utf8')) as { answer?: unknown };
		return readEyeAnswer(kept.answer, shown);
	} catch {
		return undefined;
	}
}

/**
 * Keep a sound answer under its key, with who gave it and what it cost, so it is paid once, and
 * beside the cost the seconds it ran and the tokens it thought, when its reviewer said.
 */
export async function keepEyeAnswer(folder: string | undefined, answer: EyeAnswer, by: EyeBy) {
	if (!folder) return;
	const { key, model, effort, mock, rows, look, slot, slots, costUsd } = by;
	const spent = { costUsd, seconds: by.seconds, thoughtTokens: by.thoughtTokens };
	const said = { verdict: answer.verdict, reason: answer.reason, realRows: answer.real };
	const who = { model, effort, ...(mock ? { mock } : {}), ...(rows ? { rows } : {}) };
	const seen = look ? { look } : {};
	const covered = { ...(slot ? { slot } : {}), ...(slots?.length ? { slots } : {}) };
	const kept = { key, ...who, ...seen, ...covered, ...spent, answer: said };
	await mkdir(folder, { recursive: true });
	await writeFile(file(folder, key), JSON.stringify(kept, null, '\t') + '\n');
}
