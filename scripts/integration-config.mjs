// Local-only browser configuration. Never reads .env.local or accepts a remote URL.
export const LOCAL_API = 'http://127.0.0.1:64321'
export const LOCAL_FRONTEND = 'http://127.0.0.1:5179'
export function integrationOverrides(environment = process.env) {
  const requested = environment.RETRACE_LOCAL_SUPABASE_URL ?? LOCAL_API
  if (requested !== LOCAL_API) throw new Error('Integration API must be the dedicated loopback Supabase project on port 64321.')
  const key = environment.RETRACE_LOCAL_SUPABASE_PUBLIC_KEY
  if (typeof key !== 'string' || !key.trim() || /\s/.test(key)) throw new Error('Set RETRACE_LOCAL_SUPABASE_PUBLIC_KEY from the isolated local project only.')
  let publicKey = key.startsWith('sb_publishable_') && key.length > 20
  if (!publicKey) {
    try { publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon' } catch { /* invalid or secret key */ }
  }
  if (!publicKey || key.startsWith('sb_secret_')) throw new Error('Only a local publishable or anon key may enter the frontend; service-role keys are forbidden.')
  return {
    configFile: false,
    cacheDir: '.integration/vite-cache',
    mode: 'integration',
    envDir: false,
    envPrefix: [],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(LOCAL_API),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key),
    },
    server: {
      host: '127.0.0.1', port: 5179, strictPort: true,
      cors: { origin: LOCAL_FRONTEND },
      headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http://127.0.0.1:64321; connect-src 'self' http://127.0.0.1:64321 ws://127.0.0.1:64321 ws://127.0.0.1:5179; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'" },
    },
  }
}
