import { expect, it } from 'vitest';
import { createTrackerIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';

it('notes the already-open tracker item for a repeat failure instead of stopping the build', async () => {
	const calls: string[][] = [];
	const duplicate = Object.assign(new Error('Command failed: tracker add'), {
		stderr:
			'tracker: not done - a similar item is already open:\n  [djre64] Factory DesignFactory part draw-factory failed twice: Row  (open, agent harness)\n'
	});
	const opener = createTrackerIssueOpener(async (args) => {
		calls.push(args);
		if (args[0] === 'add') throw duplicate;
		return { stdout: '' };
	});
	const issue = await opener.open('Factory DesignFactory part draw-factory failed twice', 'Row x');
	expect(issue.id).toBe('djre64');
	expect(calls.at(-1)).toEqual([
		'note',
		'djre64',
		'Factory DesignFactory part draw-factory failed twice: Row x'
	]);
	expect(opener.opened).toEqual([issue]);
});

it('never notes a failure on an open tracker item for a different part', async () => {
	const calls: string[][] = [];
	const unrelated = Object.assign(new Error('Command failed: tracker add'), {
		stderr:
			'tracker: not done - a similar item is already open:\n  [b2pvbx] Factory DesignFactory part draw-factory failed twice: Row  (open, agent harness)\n'
	});
	const opener = createTrackerIssueOpener(async (args) => {
		calls.push(args);
		if (args[0] === 'add') throw unrelated;
		return { stdout: '' };
	});
	const issue = await opener.open('Factory DesignFactory part read-brief failed twice', 'Row y');
	expect(calls.map((c) => c[0])).toEqual(['add']);
	expect(issue.id).toBe('not-filed');
	expect(issue.text).toContain('Row y');
	expect(issue.text).toContain('b2pvbx');
	expect(opener.opened).toEqual([issue]);
});

it('reads the new tracker item id from its tag, not a six-letter word in the title', async () => {
	const opener = createTrackerIssueOpener(async () => ({
		stdout: 'added: [k3j9x2] Factory DesignFactory part fix-factory failed twice: Row x\n'
	}));
	const issue = await opener.open('Factory DesignFactory part fix-factory failed twice', 'Row x');
	expect(issue.id).toBe('k3j9x2');
});

it('keeps the build report when tracker refuses because Daniel ignored a similar item', async () => {
	const ignored = Object.assign(new Error('Command failed: tracker add'), {
		stderr:
			'tracker: not done - already reported, and Daniel decided to IGNORE it:\n  [kbct88] Factory DesignFactory part fix-factory failed twice: Row (agent harness)\n'
	});
	const opener = createTrackerIssueOpener(async () => {
		throw ignored;
	});
	const issue = await opener.open('Factory UIRefineFactory part apply-edits failed twice', 'Row z');
	expect(issue).toMatchObject({ id: 'not-filed', text: expect.stringContaining('Row z') });
	expect(issue.text).toContain('kbct88');
});
