import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosSessionCommand } from '../../src/services/projects-sessions/tracker-cos-supervisor/cosSessionCommand';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-session-command';
const symbol = 'cosSessionCommand';

const options = {
	claude: '/c/claude',
	name: "Dan's Chief",
	model: 'm1',
	effort: 'high',
	prompts: { fresh: 'F prompt', resume: 'R prompt' }
} as CosSupervisorOptions;

const settings =
	'{"env":{"CLAUDE_CODE_RESUME_TOKEN_THRESHOLD":"1000000000","CLAUDE_CODE_RESUME_THRESHOLD_MINUTES":"1000000000"}}';

const prefix = [
	'export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
	'unset CLAUDECODE CLAUDE_CODE_ENTRYPOINT CLAUDE_CODE_SESSION_ID CLAUDE_CODE_CHILD_SESSION'
];
const suffix = 'exec "${SHELL:-/bin/sh}" -l';

test('fresh builds the shell line for a fresh session', () => {
	const launch = `'/c/claude' '--dangerously-skip-permissions' '--remote-control' 'Dan'\\''s Chief' '--model' 'm1' '--effort' 'high' '--settings' '${settings}' '--session-id' 'id-1' 'F prompt'`;
	const expected = [...prefix, launch, suffix].join('; ');
	const output = cosSessionCommand(options, { mode: 'fresh', sessionId: 'id-1' });
	expect(output).toBe(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'fresh',
			evidence: 'examples-cases',
			file: 'fresh.json'
		},
		[{ name: 'fresh session shell line', input: { mode: 'fresh', sessionId: 'id-1' }, output }]
	);
});

test('resume uses --resume and the resume prompt', () => {
	const output = cosSessionCommand(options, { mode: 'resume', sessionId: 'id-2' });
	expect(output).toContain("'--resume' 'id-2' 'R prompt'; exec");
	expect(output).not.toContain('--session-id');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'resume',
			evidence: 'examples-cases',
			file: 'resume.json'
		},
		[{ name: 'resume session shell line', input: { mode: 'resume', sessionId: 'id-2' }, output }]
	);
});
