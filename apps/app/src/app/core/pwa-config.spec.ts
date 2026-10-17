import { expect, it } from 'vitest';
import { habilitarPwa } from './pwa-config.js';

it('registra service worker únicamente en producción web', () => {
  expect(habilitarPwa(false, false)).toBe(true);
  expect(habilitarPwa(true, false)).toBe(false);
  expect(habilitarPwa(false, true)).toBe(false);
  expect(habilitarPwa(true, true)).toBe(false);
});
