// @harness-uid u_mcvctd4jcs
import type {
	TrackerAttachment,
	TrackerAttachmentDocument
} from '../../../../../../src/utils/projects-sessions/trackerAttachment.types';

import type { DesignCanvasData } from '../../../utils/planning-collaboration/designCanvas.types';

export type SpecAttachmentContent = TrackerAttachmentDocument | { canvas: DesignCanvasData };

/** Each screen fetches documents its own way; null means it is not available there. */
export type LoadSpecDocument = (
	attachment: TrackerAttachment
) => Promise<SpecAttachmentContent | null>;
