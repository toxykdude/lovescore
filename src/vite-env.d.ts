/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly TEST_SUPABASE_URL?: string
  readonly TEST_SUPABASE_ANON_KEY?: string
  readonly TEST_A_EMAIL?: string
  readonly TEST_A_PASSWORD?: string
  readonly TEST_B_EMAIL?: string
  readonly TEST_B_PASSWORD?: string
  readonly TEST_C_EMAIL?: string
  readonly TEST_C_PASSWORD?: string
}
