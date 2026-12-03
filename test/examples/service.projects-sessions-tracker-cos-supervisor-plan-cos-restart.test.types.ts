import type { CosRestartPlan } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

export type StartPlan = Extract<CosRestartPlan, { action: 'start' }>;
