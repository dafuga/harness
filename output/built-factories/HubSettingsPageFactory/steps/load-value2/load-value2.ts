export async function executeLoadValue2(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== 'object' || !('value2' in input) || input.value2 === undefined) {
    const error = new Error('MALFORMED_REQUEST: value2 is required') as Error & { code: string };
    error.code = 'MALFORMED_REQUEST';
    throw error;
  }
  return { projectsValue: input.value2 };
}
