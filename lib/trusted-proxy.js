import { isIP } from 'node:net';

// Only explicitly verified addresses or narrow CIDRs are accepted.
// No numeric hop counts, named private networks, or blanket trust.
export function parseTrustedProxies(value = '') {
  if (typeof value !== 'string') throw new Error('Invalid TRUSTED_PROXY_CIDRS');
  if (!value.trim()) return false;
  const entries = value.split(',').map(s => s.trim());
  for (const entry of entries) {
    const parts = entry.split('/');
    const family = isIP(parts[0]);
    if (!family || parts.length > 2 || parts[0].includes('%')) throw new Error('Invalid TRUSTED_PROXY_CIDRS');
    if (parts.length === 2) {
      const min = family === 4 ? 24 : 64;
      const max = family === 4 ? 32 : 128;
      const bits = Number(parts[1]);
      if (!/^[0-9]+$/.test(parts[1]) || bits < min || bits > max) throw new Error('Unsafe TRUSTED_PROXY_CIDRS');
    }
  }
  return [...new Set(entries)];
}
