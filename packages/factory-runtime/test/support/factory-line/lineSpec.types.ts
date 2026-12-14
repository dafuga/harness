import type { FactoryStep } from '../../../src/validators/factory-spec/FactorySpec.types';

export type LineStepInput = Partial<FactoryStep> & { id: string };
