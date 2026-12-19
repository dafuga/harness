import { expect, test, vi } from 'vitest';
import { ModulesStatusCommand } from '../../../src/commands/projects-sessions/ModulesStatusCommand';

test('Tracker rejects an unknown status option before reading repositories', async () => {
	const error = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
	try {
		expect(await new ModulesStatusCommand().run(['--unknown'])).toBe(1);
		expect(error).toHaveBeenCalledWith(expect.stringContaining("unknown option '--unknown'"));
	} finally {
		error.mockRestore();
	}
});
