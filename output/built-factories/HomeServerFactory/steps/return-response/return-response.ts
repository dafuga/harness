export async function executeReturnResponse(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const required = ['owner-verification', 'browser-result', 'browser-store-intents', 'native-result', 'native-store-intents', 'wanted-plan-documents'];
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(input, key) || input[key] === undefined || input[key] === null) {
      const error = new Error(`Missing required input: ${key}`) as Error & { code: number };
      error.code = 400;
      throw error;
    }
  }
  const browserIntents = input['browser-store-intents'];
  const nativeIntents = input['native-store-intents'];
  if (!Array.isArray(browserIntents) || !Array.isArray(nativeIntents)) {
    const error = new Error('Store intents must be arrays') as Error & { code: number };
    error.code = 400;
    throw error;
  }
  const verification = input['owner-verification'];
  const details = typeof verification === 'object' && verification !== null ? verification as Record<string, unknown> : {};
  const channel = details['sync-channel'] ?? details.syncChannel ?? (details.home === true ? 'home' : 'chat');
  return {
    'json-reply': {
      'browser-result': input['browser-result'],
      'native-result': input['native-result'],
      'wanted-plan-documents': input['wanted-plan-documents']
    },
    'headers': { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' },
    'store-intents': [...browserIntents, ...nativeIntents],
    'sync-channel': channel
  };
}