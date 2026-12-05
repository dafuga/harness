import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	cosLaunchAgentLabel,
	cosLaunchAgentPlist
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosLaunchAgentPlist';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-launch-agent-plist';
const symbol = 'cosLaunchAgentPlist';

test('plist builds a minute-interval LaunchAgent', () => {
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
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'plist',
			evidence: 'examples-cases',
			file: 'plist.json'
		},
		[
			{
				name: 'minute-interval agent with program and log',
				input,
				output: {
					label: cosLaunchAgentLabel,
					startInterval: 60,
					programArguments: ['/bin/h', 'run'],
					standardOutPath: '/l.log',
					standardErrorPath: '/l.log'
				}
			}
		]
	);
});

test('escape encodes XML characters in program and log values', () => {
	const input = { program: ['a&<b>"'], log: '/x&y' };
	const plist = cosLaunchAgentPlist(input);
	expect(plist).toContain('<string>a&amp;&lt;b&gt;"</string>');
	expect(plist).toContain('<string>/x&amp;y</string>');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'escape',
			evidence: 'examples-cases',
			file: 'escape.json'
		},
		[
			{
				name: 'ampersand, angle brackets and log path escaped',
				input,
				output: {
					programArgument: 'a&amp;&lt;b&gt;"',
					logPath: '/x&amp;y'
				}
			}
		]
	);
});
