import type { brokerAt } from '../fixture';

export type Broker = Awaited<ReturnType<typeof brokerAt>>;
