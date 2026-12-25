// @harness-uid u_canopen001
import { z } from 'zod';
import type { CanOpenProjectDecision, CanOpenProjectSettings } from './checkCanOpenProject.types';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ open: z.custom((value) => typeof value === 'function') });

/**
 * Lets a read go on only if you can open that project. It runs right after check-access and
 * never allows a change or a comment. A refusal the lookup throws is passed on unchanged.
 */
export function checkCanOpenProject<P>(settings: CanOpenProjectSettings<P>) {
	moduleSettings('check-can-open-project', schema, settings);
	return async (actorId: string, projectId: string): Promise<CanOpenProjectDecision<P>> => {
		if (!actorId.trim() || !projectId.trim()) return { allowed: false, reason: 'blank' };
		const project = await settings.open(actorId, projectId);
		return project ? { allowed: true, project } : { allowed: false, reason: 'not-open' };
	};
}
