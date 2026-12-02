import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // SQL tests share one database when DATABASE_URL points at a real Postgres,
    // so files must not run concurrently. Unit tests are fast enough anyway.
    fileParallelism: false,
    projects: [
      { test: { name: 'unit', environment: 'jsdom', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], exclude: ['src/lib/repo/supabase.test.ts'] } },
      // Live backend: needs TEST_* credentials (see .env.example); skipped otherwise.
      // Each step is several network round-trips to the live project.
      { test: { name: 'supabase', environment: 'node', include: ['src/lib/repo/supabase.test.ts'], testTimeout: 60_000 } },
      { test: { name: 'sql', environment: 'node', include: ['supabase/**/*.test.ts'] } },
      { test: { name: 'server', environment: 'node', include: ['server/**/*.test.ts'] } },
    ],
  },
})
