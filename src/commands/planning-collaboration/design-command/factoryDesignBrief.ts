// @harness-uid u_mivrfzcqpq
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';

const FACTORY_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
export const FACTORY_BRIEF_MIN_LINES = 5;
export const FACTORY_BRIEF_MAX_LINES = 15;

/** Refuse names that are not a single safe folder name under designs/factories/. */
export function validateFactoryName(name: string): void {
	if (!FACTORY_NAME_PATTERN.test(name)) {
		throw new ExpectedCliError(
			`unsafe-name: factory name "${name}" must start with a letter and use letters, digits, dashes or underscores.`
		);
	}
}

/** Read the brief from --spec or --goal; it must have 5-15 non-empty lines. */
export function readFactoryBrief(root: string, options: { goal?: string; specPath?: string }) {
	const text = options.specPath
		? readFileSync(resolve(root, options.specPath), 'utf8')
		: (options.goal ?? '');
	const brief = text.trim();
	const lines = brief.split('\n').filter((line) => line.trim().length > 0).length;
	if (lines < FACTORY_BRIEF_MIN_LINES || lines > FACTORY_BRIEF_MAX_LINES) {
		throw new ExpectedCliError(
			`brief-length: the brief has ${lines} line(s); write ${FACTORY_BRIEF_MIN_LINES}-${FACTORY_BRIEF_MAX_LINES} lines with --goal or --spec.`
		);
	}
	return brief;
}
