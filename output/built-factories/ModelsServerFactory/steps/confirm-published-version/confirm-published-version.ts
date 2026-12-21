export async function executeConfirmPublishedVersion(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const intent = input['publish intent'];
  const receipt = input['host write receipt'];
  if (!intent || typeof intent !== 'object' || Array.isArray(intent) || !receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    return fail('INVALID_PAYLOAD');
  }
  const publishIntent = intent as Record<string, unknown>;
  const writeReceipt = receipt as Record<string, unknown>;
  if (typeof publishIntent.version !== 'string' || !publishIntent.version.trim() || typeof publishIntent.host !== 'string' || !publishIntent.host.trim() || typeof writeReceipt.version !== 'string' || !writeReceipt.version.trim() || typeof writeReceipt.host !== 'string' || !writeReceipt.host.trim() || typeof writeReceipt.success !== 'boolean') {
    return fail('INVALID_PAYLOAD');
  }
  if (!writeReceipt.success) return fail('NOT_PUBLISHED');
  if (publishIntent.version !== writeReceipt.version || publishIntent.host !== writeReceipt.host) return fail('UNCONFIRMED_PROPAGATION');
  return { 'confirmed published version or not-published result': { published: true, version: publishIntent.version, host: publishIntent.host } };
}