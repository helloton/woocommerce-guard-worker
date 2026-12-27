/** Runs in front of each test file. The files share one runtime, which is several times faster than a new one for each. */
import { afterEach, beforeEach, vi } from 'vitest';
import { openStore } from './store.js';

beforeEach(openStore);

afterEach(() => {
  vi.restoreAllMocks();
});
