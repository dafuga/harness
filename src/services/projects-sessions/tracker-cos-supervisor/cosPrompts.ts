// @harness-uid u_ibrwzsw3iu
import type { CosRestartMode } from '../TrackerCosSupervisorService.types';

const quietNight = "Don't message Daniel between 22:00 and 08:00 Lisbon.";

export const chiefOfStaffPrompts: Record<CosRestartMode, string> = {
	resume: `Tracker restarted automatically after the session ended unexpectedly. Re-read HANDOFF.md, starting with In flight for Daniel, check what already ran before repeating it, and recreate your session-only jobs. ${quietNight}`,
	fresh: `Fresh Chief of Staff after a crash: follow the chief-of-staff skill start steps (read HANDOFF.md), recreate your session-only jobs, then give Daniel a full status update. ${quietNight} At night, hold that update until after 08:00.`
};

const testOnly =
	'This is a test session of the Tracker session supervisor, not the Chief of Staff. Do not load skills, run tools or message anyone.';

/** What every other supervised session is told unless its own prompts are given. */
export const testSessionPrompts: Record<CosRestartMode, string> = {
	resume: `${testOnly} It was restarted after ending. Reply with the one word resumed.`,
	fresh: `${testOnly} Reply with the one word ready.`
};
