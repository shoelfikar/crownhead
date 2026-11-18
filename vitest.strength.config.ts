import { defineConfig } from 'vitest/config'

// Slow proofs of playing strength, kept out of `npm test`. Files run side by side.
export default defineConfig({
  test: { include: ['tools/**/*.strength.ts'], testTimeout: 300_000, maxWorkers: 4 },
})
