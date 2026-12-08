// @harness-uid u_mivrfzcqpq
/**
 * Live model for every factory command AI step (design now; plan and build will reuse it).
 * One consumer today, so it stays beside the design command until a second command imports it.
 */
export const FACTORY_AI_MODEL = 'claude-sonnet-5-5' as const;
export const FACTORY_AI_EFFORT = 'high' as const;
