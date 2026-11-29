// @harness-uid u_sbz3zzk4fx
import { createHash } from 'node:crypto';
import { stripVTControlCharacters } from 'node:util';

type Failure = { id: string; signature: string };

/** Read complete assertion reports and known release guard diagnostics from a check log. */
export function checkFailureSignatures(
	checkId: string,
	output: string,
	checkout: string
): Failure[] {
	const log = stripVTControlCharacters(output)
		.replaceAll('\r', '')
		.replaceAll(checkout + '/', '')
		.replaceAll(checkout.replace(/^\/var\//, '/private/var/') + '/', '');
	if (/\[output truncated\]|Unhandled Errors|Uncaught Exception|\[harness\] settling/i.test(log))
		return [];
	const guards = guardFailures(checkId, log);
	const failures = guards.length ? guards : testFailures(log);
	return failures.sort((left, right) => left.id.localeCompare(right.id));
}

function guardFailures(checkId: string, log: string): Failure[] {
	if (checkId === 'units:check') {
		const stale = log.match(/^Registry is stale; run harness units index --write \((.+)\)$/m);
		if (!stale) return [];
		const contracts = [...log.matchAll(/^(?:Error: )?([\w.-]+): (contract .+)$/gm)];
		const otherErrors = log
			.split('\n')
			.some((line) => line.startsWith('Error: ') && !/^Error: [\w.-]+: contract /.test(line));
		if (otherErrors) return [];
		return [
			failure('unit-registry:stale', stale[1]!),
			...contracts.map(([, unit, issue]) => failure(`unit-registry:${unit}:${issue}`, issue!))
		];
	}
	if (checkId !== 'check:desktop' && checkId !== 'ios:check:limits') return [];
	const summary = log.match(/^\d+ Swift files checked; (\d+) findings?\.$/m);
	const limits = [...log.matchAll(/^([\w./-]+\.swift): (file has \d+ lines)$/gm)];
	if (!summary || Number(summary[1]) !== limits.length) return [];
	return limits.map(([, file, detail]) => failure(`swift-source-limit:${file}`, detail!));
}

function testFailures(log: string): Failure[] {
	if (/^bun test v\d/m.test(log)) return bunFailures(log);
	if (/^\s*\d+\) .*\.spec\.[cm]?[jt]sx?:\d+:\d+ › /m.test(log)) return playwrightFailures(log);
	return vitestFailures(log);
}

function bunFailures(log: string): Failure[] {
	const count = log.match(/^\s*(\d+) fail\s*$/m)?.[1];
	const cases = [...log.matchAll(/^\(fail\) (.+?)(?: \[[\d.]+ms\])?$/gm)];
	let start = 0;
	const failures = cases.flatMap((match) => {
		const block = log.slice(start, match.index);
		start = match.index + match[0].length;
		const file = [...log.slice(0, start).matchAll(/^([^\s:]+\.[cm]?[jt]sx?):$/gm)].at(-1)?.[1];
		const errors = block.match(/^error: .*$/gm) ?? [];
		const detail = block.match(/^(?:error|Expected|Received):.*$/gm) ?? [];
		return file && errors.length && errors.every((error) => error.startsWith('error: expect('))
			? [failure(`${file} › ${match[1]}`, detail.join('\n'))]
			: [];
	});
	return completeFailures(count, failures);
}

function playwrightFailures(log: string): Failure[] {
	const count = log.match(/^  (\d+) failed\s*$/m)?.[1];
	const cases = log.split(/^\s*\d+\) /m).slice(1);
	const failures = cases.flatMap((block) => {
		const id = block
			.split('\n', 1)[0]
			?.trim()
			.replace(/:\d+:\d+(?= › )/, '');
		const errors = block.match(/^ {4}Error: .*$/gm) ?? [];
		const detail = block.match(/^ {4}(?:Error|Locator|Expected|Received):.*$/gm) ?? [];
		const assertion = errors[0]?.startsWith('    Error: expect(');
		const supported = errors.every(
			(error) =>
				error.startsWith('    Error: expect(') || error === '    Error: element(s) not found'
		);
		return id && assertion && supported ? [failure(id, detail.join('\n'))] : [];
	});
	return completeFailures(count, failures);
}

function vitestFailures(log: string): Failure[] {
	const count = log.match(/^\s*Tests\s+(\d+) failed\b/m)?.[1];
	const cases = log.split(/^\s*FAIL\s+/m).slice(1);
	const failures = cases.flatMap((block) => {
		const id = block
			.split('\n', 1)[0]
			?.trim()
			.replace(/\s+>\s+/g, ' › ');
		const assertion = block.match(/^AssertionError: (.+)$/m)?.[1];
		const assertionBlock = block.split(/^\s*❯ /m, 1)[0]!;
		const diff = assertionBlock.match(/^[+-] .*$/gm) ?? [];
		return id && assertion ? [failure(id, [assertion, ...diff].join('\n'))] : [];
	});
	return completeFailures(count, failures);
}

function completeFailures(count: string | undefined, failures: Failure[]): Failure[] {
	return Number(count) === failures.length &&
		new Set(failures.map(({ id }) => id)).size === failures.length
		? failures
		: [];
}

function failure(id: string, message: string): Failure {
	return {
		id,
		signature: createHash('sha256')
			.update(
				message
					.split('\n')
					.map((line) => line.trim())
					.join('\n')
					.trim()
			)
			.digest('hex')
	};
}
