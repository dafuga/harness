import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	cosLaunchAgentLabel,
	cosLaunchAgentPlist
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosLaunchAgentPlist';

const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-cos-supervisor-cos-launch-agent-plist',
			symbol: 'cosLaunchAgentPlist',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);

test('Builds a minute-interval LaunchAgent', () => {
	const input = { program: ['/bin/h', 'run'], log: '/l.log' };
	const plist = cosLaunchAgentPlist(input);

	expect(cosLaunchAgentLabel).toBe('local.harness.cos-supervisor');
	expect(plist.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
	expect(plist).toContain('<key>Label</key>\n\t<string>local.harness.cos-supervisor</string>');
	expect(plist).toContain(
		'<array>\n\t\t<string>/bin/h</string>\n\t\t<string>run</string>\n\t</array>'
	);
	expect(plist).toContain('<key>StartInterval</key>\n\t<integer>60</integer>');
	expect(plist).toContain('<key>RunAtLoad</key>\n\t<true/>');
	expect(plist).toContain('<key>AbandonProcessGroup</key>\n\t<true/>');
	expect(plist).toContain('<key>LANG</key>\n\t\t<string>en_US.UTF-8</string>');
	expect(plist).toContain('<key>StandardOutPath</key>\n\t<string>/l.log</string>');
	expect(plist).toContain('<key>StandardErrorPath</key>\n\t<string>/l.log</string>');
	record('plist', [
		{
			name: 'two-argument program with a plain log path',
			input,
			output: { label: cosLaunchAgentLabel, startsWithXmlDeclaration: true }
		}
	]);
});

test('Escapes XML characters in values', () => {
	const input = { program: ['a&<b>"'], log: '/x&y' };
	const plist = cosLaunchAgentPlist(input);

	expect(plist).toContain('<string>a&amp;&lt;b&gt;"</string>');
	expect(plist).toContain('<string>/x&amp;y</string>');
	record('escape', [
		{
			name: 'ampersand, angle brackets in program and ampersand in log are escaped',
			input,
			output: {
				programEscaped: '<string>a&amp;&lt;b&gt;"</string>',
				logEscaped: '<string>/x&amp;y</string>'
			}
		}
	]);
});
