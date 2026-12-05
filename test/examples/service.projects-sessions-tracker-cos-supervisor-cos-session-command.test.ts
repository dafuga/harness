import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosSessionCommand } from '../../src/services/projects-sessions/tracker-cos-supervisor/cosSessionCommand';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

const options = {
	claude: '/c/claude',
	name: "Dan's Chief",
	model: 'm1',
	effort: 'high',
	prompts: { fresh: 'F prompt', resume: 'R prompt' }
} as CosSupervisorOptions;

const unattendedSettings =
	'{"env":{"CLAUDE_CODE_RESUME_TOKEN_THRESHOLD":"1000000000","CLAUDE_CODE_RESUME_THRESHOLD_MINUTES":"1000000000"}}';

const freshExpected = [
	'export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
	'unset CLAUDECODE CLAUDE_CODE_ENTRYPOINT CLAUDE_CODE_SESSION_ID CLAUDE_CODE_CHILD_SESSION',
	`'/c/claude' '--dangerously-skip-permissions' '--remote-control' 'Dan'\\''s Chief' '--model' 'm1' '--effort' 'high' '--settings' '${unattendedSettings}' '--session-id' 'id-1' 'F prompt'`,
	'exec "${SHELL:-/bin/sh}" -l'
].join('; ');

test('fresh mode launches a new session with the fresh prompt', () => {
	const conversation = { mode: 'fresh' as const, sessionId: 'id-1' };
	const command = cosSessionCommand(options, conversation);
	expect(command).toBe(freshExpected);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-cos-supervisor-cos-session-command',
			symbol: 'cosSessionCommand',
			state: 'fresh',
			evidence: 'examples-cases',
			file: 'fresh.json'
		},
		[{ name: 'fresh session shell line', input: { options, conversation }, output: command }]
	);
});

test('resume mode resumes the session with the resume prompt', () => {
	const conversation = { mode: 'resume' as const, sessionId: 'id-2' };
	const command = cosSessionCommand(options, conversation);
	expect(command).toContain("'--resume' 'id-2' 'R prompt'; exec");
	expect(command).not.toContain('--session-id');
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-cos-supervisor-cos-session-command',
			symbol: 'cosSessionCommand',
			state: 'resume',
			evidence: 'examples-cases',
			file: 'resume.json'
		},
		[{ name: 'resume session shell line', input: { options, conversation }, output: command }]
	);
});
