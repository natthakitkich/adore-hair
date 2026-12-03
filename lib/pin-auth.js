import { timingSafeEqual } from 'node:crypto';

const QUARTER_HOUR = 15 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

export const isFourDigitPin = value =>
  typeof value === 'string' && /^[0-9]{4}$/.test(value);

// Only failures are counted. Global caps also protect against rotating IPs.
// State is intentionally local to this process; use a durable shared limiter
// before enabling PIN mode on multiple instances or frequently restarted hosts.
export function createPinGuard({ pin, now = Date.now }) {
  if (!isFourDigitPin(pin)) throw new Error('OWNER_PIN must contain exactly four digits');
  const expected = Buffer.from(pin);
  let failures = [];

  return function check(value, ip) {
    const time = now();
    failures = failures.filter(entry => entry.time > time - DAY);
    const recent = failures.filter(entry => entry.time > time - QUARTER_HOUR);
    const sameIP = recent.filter(entry => entry.ip === ip);
    const waits = [
      [sameIP, 5, QUARTER_HOUR],
      [recent, 10, QUARTER_HOUR],
      [failures, 20, DAY]
    ].filter(([entries, max]) => entries.length >= max)
      .map(([entries, max, window]) =>
        entries[entries.length - max].time + window - time
      );
    if (waits.length) {
      return { ok: false, status: 429, retryAfter: Math.max(1, Math.ceil(Math.max(...waits) / 1000)) };
    }
    if (isFourDigitPin(value) && timingSafeEqual(Buffer.from(value), expected)) {
      return { ok: true };
    }
    failures.push({ time, ip });
    return { ok: false, status: 401 };
  };
}
