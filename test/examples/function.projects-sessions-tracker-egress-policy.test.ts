import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	TRACKER_EGRESS_BASELINE_HOSTS,
	claudeEgressArguments,
	codexEgressArguments,
	trackerEgressArguments,
	trackerEgressPolicy
} from '../../src/utils/projects-sessions/trackerEgressPolicy';
import type { TrackerEgressPolicy } from '../../src/utils/projects-sessions/trackerEgressPolicy.types';

test('Adds normalised tracker hosts to the sorted baseline', () => {
	const input = {
		trackerHosts: [' Hub.Example.com ', '100.100.1.2'],
		projectHosts: ['github.com']
	};
	const output = trackerEgressPolicy(input);
	expect(output.hosts).toHaveLength(TRACKER_EGRESS_BASELINE_HOSTS.length + 2);
	expect(output.hosts).toContain('hub.example.com');
	expect(output.hosts).toContain('100.100.1.2');
	expect(output.hosts.filter((host) => host === 'github.com')).toHaveLength(1);
	expect(output.hosts).toEqual([...output.hosts].sort());
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'trackerEgressPolicy',
			state: 'adds-normalised-tracker-hosts-to-the-sorted-baseline',
			evidence: 'examples-cases',
			file: 'adds-normalised-tracker-hosts-to-the-sorted-baseline.json'
		},
		[{ name: 'mixed case, whitespace, tailnet and duplicate baseline host', input, output }]
	);
});

test('Fails closed without tracker hosts', () => {
	const input = { trackerHosts: [] };
	const error = new TypeError('The egress pilot needs at least one Tracker callback host');
	expect(() => trackerEgressPolicy(input)).toThrow(error);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'trackerEgressPolicy',
			state: 'fails-closed-without-tracker-hosts',
			evidence: 'examples-cases',
			file: 'fails-closed-without-tracker-hosts.json'
		},
		[{ name: 'empty Tracker callback host list', input, output: { error: error.message } }]
	);
});

test('Refuses wildcards, ports and project ip literals', () => {
	const wildcardInput = { trackerHosts: ['*.example.com'] };
	const portInput = { trackerHosts: ['hub.example.com:443'] };
	const projectIpInput = { trackerHosts: ['hub.example.com'], projectHosts: ['100.100.1.2'] };
	const wildcardError =
		'Egress hosts must be exact DNS names without wildcards or ports: *.example.com';
	expect(() => trackerEgressPolicy(wildcardInput)).toThrow(new TypeError(wildcardError));
	expect(() => trackerEgressPolicy(portInput)).toThrow(
		new TypeError(
			'Egress hosts must be exact DNS names without wildcards or ports: hub.example.com:443'
		)
	);
	expect(() => trackerEgressPolicy(projectIpInput)).toThrow(
		new TypeError('Egress hosts must be exact DNS names without wildcards or ports: 100.100.1.2')
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'trackerEgressPolicy',
			state: 'refuses-wildcards-ports-and-project-ip-literals',
			evidence: 'examples-cases',
			file: 'refuses-wildcards-ports-and-project-ip-literals.json'
		},
		[
			{ name: 'wildcard Tracker host', input: wildcardInput, output: { error: wildcardError } },
			{
				name: 'Tracker host with port',
				input: portInput,
				output: {
					error:
						'Egress hosts must be exact DNS names without wildcards or ports: hub.example.com:443'
				}
			},
			{
				name: 'project tailnet address',
				input: projectIpInput,
				output: {
					error: 'Egress hosts must be exact DNS names without wildcards or ports: 100.100.1.2'
				}
			}
		]
	);
});

test('Builds Claude and Codex arguments', () => {
	const policy: TrackerEgressPolicy = { hosts: ['a.example.com'] };
	const claudeOutput = trackerEgressArguments('claude', policy);
	const codexOutput = trackerEgressArguments('codex', policy);
	expect(claudeOutput).toEqual([
		'--settings',
		JSON.stringify({
			sandbox: {
				enabled: true,
				autoAllowBashIfSandboxed: true,
				allowUnsandboxedCommands: false,
				network: { allowedDomains: ['a.example.com'] }
			}
		}),
		'--strict-mcp-config',
		'--disallowedTools',
		'WebFetch,WebSearch'
	]);
	expect(codexOutput.at(-1)).toBe(
		'permissions.tracker-egress.network.domains={"a.example.com"="allow","127.0.0.1"="allow"}'
	);
	const claudeDirect = claudeEgressArguments(policy);
	const codexDirect = codexEgressArguments(policy);
	expect(claudeDirect).toEqual(claudeOutput);
	expect(codexDirect).toEqual(codexOutput);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'trackerEgressArguments',
			state: 'builds-claude-and-codex-arguments',
			evidence: 'examples-cases',
			file: 'builds-claude-and-codex-arguments.json'
		},
		[
			{
				name: 'Claude launch arguments',
				input: { provider: 'claude', policy },
				output: claudeOutput
			},
			{ name: 'Codex launch arguments', input: { provider: 'codex', policy }, output: codexOutput }
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'claudeEgressArguments',
			state: 'builds-claude-and-codex-arguments',
			evidence: 'examples-cases',
			file: 'builds-claude-and-codex-arguments.json'
		},
		[{ name: 'Claude helper output', input: { policy }, output: claudeDirect }]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-egress-policy',
			symbol: 'codexEgressArguments',
			state: 'builds-claude-and-codex-arguments',
			evidence: 'examples-cases',
			file: 'builds-claude-and-codex-arguments.json'
		},
		[{ name: 'Codex helper output', input: { policy }, output: codexDirect }]
	);
});
