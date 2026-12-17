import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Unit tests: pure logic only (no browser, no network).
export default defineConfig({
  plugins: [react()],
  test: { include: ['tests/unit/**/*.test.js'], environment: 'node' },
});
