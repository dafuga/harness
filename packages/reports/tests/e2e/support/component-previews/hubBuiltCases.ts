import { NOW } from '../projectOverviewFixture';
import { catalogReminders, catalogStamp } from './hubHomeReminderData';
import { previewUnits } from './units';
import type { PreviewCases, PreviewProps } from './shared.types';
import type { SendHomeChat } from '../../../../src/lib/projects-sessions/hub-home/hubHome.types';

/**
 * Every part of a built Hub page ships the sample values of its approved design as `example`;
 * the catalog draws each part with them, so a new built part needs no fixture of its own here.
 */
const examples = import.meta.glob<PreviewProps>(
	'../../../../../hub/src/built/components/**/*.svelte',
	{ eager: true, import: 'example' }
);
const builtCases = Object.fromEntries(
	Object.entries(examples).flatMap(([path, example]) => {
		const source = path.replace('../../../../../hub/', 'packages/hub/');
		const unit = previewUnits.find((entry) => entry.source === source);
		return unit && example ? [[unit.id, example]] : [];
	})
);

const send: SendHomeChat = async ({ id }) => ({ id, status: 'sent' });
const receipt = async (id: string) => ({ id, status: 'sent' as const });

/** The built Reminders page over the Mac's two reminders and one kept in the personal store. */
const builtReminders = {
	reminders: catalogReminders,
	stored: [
		{
			id: 'preview-stored-library',
			title: 'Return the sample library books',
			dueAt: catalogStamp(26),
			scope: 'personal' as const,
			context: 'Errands'
		}
	],
	scope: 'both' as const,
	now: NOW,
	send,
	receipt
};

/** Hub reminder parts and the agent channel action the catalog draws with sample values only. */
export const hubBuiltCases: PreviewCases = {
	...builtCases,
	'hub.component.projects-sessions-hub-built-reminders': builtReminders,
	'reports.component.projects-sessions-hub-home-hub-home-agent-channels': {
		agentId: 'atlas',
		name: 'Atlas'
	}
};
