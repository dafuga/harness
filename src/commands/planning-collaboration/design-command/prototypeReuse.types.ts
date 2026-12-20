import type { PrototypeBundle } from './prototypeSchema';

export type Plans = PrototypeBundle['plans'];
export type Component = Plans[string]['components'][number];
