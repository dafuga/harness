import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerNonWorkAgent,
	trackerPersonalAgent,
	trackerReminderTitle,
	trackerUnattendedHold
} from '../../src/utils/projects-sessions/trackerUnattendedHold';

test('Allows an ordinary project task', () => {
	const input = { title: 'Implement offline export', agent: 'project-data-tools' };
	const output = trackerUnattendedHold(input);
	expect(output).toBeNull();
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerUnattendedHold',
			evidence: 'examples-cases',
			state: 'allows-an-ordinary-project-task',
			file: 'allows-an-ordinary-project-task.json'
		},
		[{ name: 'routine project task', input, output }]
	);
});

test('Holds reminders and decisions for human handling', () => {
	const reminderInput = { title: '  Watch: review the weekly report' };
	const decisionInput = { title: 'Decision: choose a release date' };
	const reminder = trackerUnattendedHold(reminderInput);
	const decision = trackerUnattendedHold(decisionInput);
	const watch = trackerReminderTitle(reminderInput.title);
	expect(reminder).toBe('decision or reminder for Daniel');
	expect(decision).toBe('decision or reminder for Daniel');
	expect(watch).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerUnattendedHold',
			evidence: 'examples-cases',
			state: 'holds-reminders-and-decisions-for-human-handling',
			file: 'holds-reminders-and-decisions-for-human-handling.json'
		},
		[
			{ name: 'leading-space Watch reminder', input: reminderInput, output: reminder },
			{ name: 'decision title', input: decisionInput, output: decision }
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerReminderTitle',
			evidence: 'examples-cases',
			state: 'holds-reminders-and-decisions-for-human-handling',
			file: 'holds-reminders-and-decisions-for-human-handling.json'
		},
		[{ name: 'leading-space Watch label', input: { title: reminderInput.title }, output: watch }]
	);
});

test('Distinguishes personal from other unattended agents', () => {
	const personal = 'personal';
	const family = 'family';
	const chief = 'cos';
	const project = 'project-data-tools';
	const personalResults = [trackerPersonalAgent(personal), trackerPersonalAgent(family)];
	const nonWorkResults = [trackerNonWorkAgent(chief), trackerNonWorkAgent(project)];
	const personalFamilyChecks = [
		trackerPersonalAgent(personal),
		trackerPersonalAgent(family),
		trackerPersonalAgent(chief),
		trackerPersonalAgent(project)
	];
	expect(personalFamilyChecks).toEqual([true, true, false, false]);
	expect(nonWorkResults).toEqual([true, false]);
	expect(personalResults).toEqual([true, true]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerPersonalAgent',
			evidence: 'examples-cases',
			state: 'distinguishes-personal-from-other-unattended-agents',
			file: 'distinguishes-personal-from-other-unattended-agents.json'
		},
		[
			{ name: 'personal agent', input: { agent: personal }, output: personalResults[0] },
			{ name: 'family agent', input: { agent: family }, output: personalResults[1] },
			{ name: 'Chief of Staff agent', input: { agent: chief }, output: personalFamilyChecks[2] },
			{ name: 'ordinary project agent', input: { agent: project }, output: personalFamilyChecks[3] }
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerNonWorkAgent',
			evidence: 'examples-cases',
			state: 'distinguishes-personal-from-other-unattended-agents',
			file: 'distinguishes-personal-from-other-unattended-agents.json'
		},
		[
			{ name: 'Chief of Staff agent', input: { agent: chief }, output: nonWorkResults[0] },
			{ name: 'ordinary project agent', input: { agent: project }, output: nonWorkResults[1] }
		]
	);
});

test("Prioritizes the production label's explicit hold", () => {
	const input = { title: 'PROD DEPLOY weekly report', agent: 'personal' };
	const output = trackerUnattendedHold(input);
	expect(output).toBe('production deploy requires an explicit launch');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-unattended-hold',
			symbol: 'trackerUnattendedHold',
			evidence: 'examples-cases',
			state: 'prioritizes-the-production-label-s-explicit-hold',
			file: 'prioritizes-the-production-label-s-explicit-hold.json'
		},
		[{ name: 'production label with personal agent', input, output }]
	);
});
