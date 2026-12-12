import type { z } from 'zod';
import type { UiNavigation } from './factoryRunUiNavigation';
import type { candidateFeedback, feedbackKey } from './factoryRunNavigationExamples';

export type CandidateFeedback = z.infer<typeof candidateFeedback>;
export type Guidance = { navigation?: UiNavigation; [feedbackKey]?: CandidateFeedback };
