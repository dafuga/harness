import type { deliverNeedsYou } from '../../src/services/projects-sessions/tracker-web-push-service/deliverNeedsYou';

export type Attempt = Parameters<typeof deliverNeedsYou>[2];
