import type { Actor } from 'collaboration';
import type { DesignCanvasData } from '../../../../../reports/src/utils/planning-collaboration/designCanvas.types';
import type { OverviewDeps } from '../tracker-overview/trackerOverviewPolicy.types';

export interface HomeDeps extends OverviewDeps {
	loadDesign?: (
		actor: Actor,
		repository: string,
		commit: string,
		name: string
	) => Promise<DesignCanvasData>;
	db?: D1Database;
	outgoingDrafts?: boolean;
	/** The account objects that push change notices; without them apps only poll. */
	accounts?: DurableObjectNamespace | null;
}
