import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { laxDb } from '../db/laxDb';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  laxDb.resetDatabase();
});
