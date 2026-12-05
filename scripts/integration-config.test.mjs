import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createServer, mergeConfig } from 'vite'
import base from '../vite.config.js'
import { integrationOverrides, LOCAL_API } from './integration-config.mjs'
const anon = `synthetic.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.synthetic`
const service = `synthetic.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.synthetic`
const publicEnvironment = { RETRACE_LOCAL_SUPABASE_PUBLIC_KEY: anon }

test('missing test configuration cannot fall back to the production environment file', () => {
  assert.throws(() => integrationOverrides({}), /local project only/)
})
test('remote, redirected, alternate-port and credential-bearing URLs are rejected', () => {
  for (const url of ['https://production.example.invalid', 'http://localhost:64321', 'http://127.0.0.1:54321', `${LOCAL_API}/`, `${LOCAL_API}?next=remote`, 'http://user:password@127.0.0.1:64321']) {
    assert.throws(() => integrationOverrides({ ...publicEnvironment, RETRACE_LOCAL_SUPABASE_URL: url }), /loopback/)
  }
})
test('service-role, secret, user and malformed keys are rejected before serving', () => {
  const user = `x.${Buffer.from(JSON.stringify({ role: 'authenticated' })).toString('base64url')}.x`
  for (const key of [service, user, 'sb_secret_synthetic', 'malformed', ' public key ']) {
    assert.throws(() => integrationOverrides({ RETRACE_LOCAL_SUPABASE_PUBLIC_KEY: key }))
  }
})
test('explicit anon/public keys produce fixed local defines without dotenv loading', () => {
  for (const key of [anon, 'sb_publishable_synthetic_local_only']) {
    const config = integrationOverrides({ RETRACE_LOCAL_SUPABASE_PUBLIC_KEY: key })
    assert.equal(config.envDir, false)
    assert.deepEqual(config.envPrefix, [])
    assert.equal(config.define['import.meta.env.VITE_SUPABASE_URL'], JSON.stringify(LOCAL_API))
    assert.equal(config.server.host, '127.0.0.1')
    assert.equal(config.server.strictPort, true)
    assert.match(config.server.headers['Content-Security-Policy'], /connect-src 'self' http:\/\/127\.0\.0\.1:64321/)
  }
})
test('actual Vite HTTP responses use only loopback config and leave .env.local unchanged', async () => {
  const fingerprint = () => createHash('sha256').update(fs.readFileSync('.env.local')).digest('hex')
  const before = fingerprint()
  const previous = process.env.VITE_SUPABASE_URL
  process.env.VITE_SUPABASE_URL = 'https://forbidden-production.example.invalid'
  let server
  try {
    server = await createServer(mergeConfig(base, { ...integrationOverrides(publicEnvironment), optimizeDeps: { noDiscovery: true, include: [] }, server: { ...integrationOverrides(publicEnvironment).server, port: 0, watch: null } }))
    await server.listen()
    const response = await fetch(`http://127.0.0.1:${server.httpServer.address().port}/src/lib/supabase.js`, { signal: AbortSignal.timeout(10000) })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self' http:\/\/127\.0\.0\.1:64321/)
    const module = await response.text()
    assert.ok(module.includes(LOCAL_API))
    assert.ok(!module.includes('forbidden-production'))
    assert.ok(!Object.keys(server.config.env).some(key => key.startsWith('VITE_')))
    assert.equal(fingerprint(), before)
  } finally {
    if (server) await server.close()
    if (previous === undefined) delete process.env.VITE_SUPABASE_URL
    else process.env.VITE_SUPABASE_URL = previous
  }
})
