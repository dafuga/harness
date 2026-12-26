import type { Actor } from 'collaboration';
import type { TrackerAttachmentDocument } from '../../../../../../src/utils/projects-sessions/trackerAttachment.types';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { OverviewDeps } from '../tracker-overview/trackerOverviewPolicy.types';

import type { HubApiRuntime } from '../../../utils/networking-security/hubRuntime';

export interface HomeDeps extends OverviewDeps {
	localFetch?: typeof fetch;
	records?: import('../../../../../engine/src/lib/development-tooling/recordEvents').RecordEndpoint;
	projects?: () => HubApiRuntime;
	loadDocument?: (
		actor: Actor,
		repository: string,
		commit: string,
		path: string
	) => Promise<TrackerAttachmentDocument>;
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
