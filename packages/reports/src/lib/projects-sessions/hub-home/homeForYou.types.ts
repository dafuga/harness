// @harness-uid u_dpe5j4r3is
import type { TrackerInfoMessage } from '../../../../../../src/repositories/projects-sessions/tracker-item-read-repository/trackerForYou.types';

export interface HomeInfoCard {
	itemId: string;
	title: string;
	project: string;
	messages: TrackerInfoMessage[];
}
