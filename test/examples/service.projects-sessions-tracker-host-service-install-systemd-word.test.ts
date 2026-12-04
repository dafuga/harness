import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { systemdWord } from '../../src/services/projects-sessions/tracker-host-service-install/systemdWord';

test('A plain word is wrapped in double quotes', () => {
	const executable = systemdWord('/usr/bin/tracker');
	const empty = systemdWord('');
	expect([executable, empty]).toEqual(['"/usr/bin/tracker"', '""']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-systemd-word',
			symbol: 'systemdWord',
			state: 'plain-word-is-double-quoted',
			evidence: 'examples-cases',
			file: 'plain-word-is-double-quoted.json'
		},
		[
			{ name: 'executable path', input: '/usr/bin/tracker', output: executable },
			{ name: 'empty word', input: '', output: empty }
		]
	);
});

test('Backslashes and double quotes get a backslash', () => {
	const backslash = systemdWord('a\\b');
	const quote = systemdWord('say "hi"');
	expect([backslash, quote]).toEqual(['"a\\\\b"', '"say \\"hi\\""']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-systemd-word',
			symbol: 'systemdWord',
			state: 'backslash-and-quote-are-escaped',
			evidence: 'examples-cases',
			file: 'backslash-and-quote-are-escaped.json'
		},
		[
			{ name: 'backslash', input: 'a\\b', output: backslash },
			{ name: 'double quote', input: 'say "hi"', output: quote }
		]
	);
});

test('Percent signs and dollar signs are doubled so systemd does not expand them', () => {
	const specifier = systemdWord('%h/run');
	const variable = systemdWord('$HOME');
	const repeatedDollar = systemdWord('a$$b');
	expect([specifier, variable, repeatedDollar]).toEqual(['"%%h/run"', '"$$HOME"', '"a$$$$b"']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-systemd-word',
			symbol: 'systemdWord',
			state: 'percent-and-dollar-are-doubled',
			evidence: 'examples-cases',
			file: 'percent-and-dollar-are-doubled.json'
		},
		[
			{ name: 'specifier', input: '%h/run', output: specifier },
			{ name: 'variable', input: '$HOME', output: variable },
			{ name: 'repeated dollar', input: 'a$$b', output: repeatedDollar }
		]
	);
});

test('A word with every special character is escaped once', () => {
	const mixed = systemdWord('\\"%$');
	expect(mixed).toBe('"\\\\\\"%%$$"');
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-systemd-word',
			symbol: 'systemdWord',
			state: 'mixed-word-escapes-in-order',
			evidence: 'examples-cases',
			file: 'mixed-word-escapes-in-order.json'
		},
		[{ name: 'backslash quote percent dollar', input: '\\"%$', output: mixed }]
	);
});
