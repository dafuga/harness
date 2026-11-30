// @harness-uid u_jxb7pgyh3k
import type { CosSupervisorOptions } from '../TrackerCosSupervisorService.types';

export type CosStateLocation = Pick<CosSupervisorOptions, 'stateDirectory' | 'session'>;
