import { createHash } from 'node:crypto';

export const CHECKSUM_PATTERN = /^sha256:[0-9a-f]{64}$/;

export function isChecksum(value) {
  return typeof value === 'string' && CHECKSUM_PATTERN.test(value);
}

export function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
}
