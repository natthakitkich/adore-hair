import { createHmac, timingSafeEqual } from 'node:crypto';

export const isFourDigitPin = value =>
  typeof value === 'string' && value.length === 4 && /^[0-9]{4}$/.test(value);

// The PIN is compared locally. Only a pseudonymous identifier and a boolean
// are sent to the service-role-only database RPC. Never fall back to RAM.
export function createPinGuard({ pin, secret, accountAttempt }) {
  if (!isFourDigitPin(pin)) throw new Error('OWNER_PIN must contain exactly four digits');
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Invalid session secret');
  if (typeof accountAttempt !== 'function') throw new Error('Missing durable PIN store');
  const expected = Buffer.from(pin);

  return async function check(value, ip, additionalVerified = true) {
    const matches = additionalVerified === true && isFourDigitPin(value) && timingSafeEqual(Buffer.from(value), expected);
    const client = createHmac('sha256', secret)
      .update('adore-pin-ip:v1:').update(String(ip || 'unknown')).digest('hex');
    try {
      const result = await accountAttempt(client, matches);
      if (result?.status === 429 && Number.isInteger(result.retry_after) &&
          result.retry_after > 0 && result.retry_after <= 86400) {
        return { ok: false, status: 429, retryAfter: result.retry_after };
      }
      if (result?.status === 200 && matches) return { ok: true };
      if (result?.status === 401 && !matches) return { ok: false, status: 401 };
    } catch {
      // Do not include the credential, identifier or DB error in the response.
    }
    return { ok: false, status: 503 };
  };
}
