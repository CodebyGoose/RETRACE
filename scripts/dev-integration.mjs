import { createServer, mergeConfig } from 'vite'
import base from '../vite.config.js'
import { integrationOverrides, LOCAL_FRONTEND } from './integration-config.mjs'
if (process.argv.length > 2) throw new Error('Integration launcher does not accept overrides.')
const server = await createServer(mergeConfig(base, integrationOverrides()))
await server.listen()
console.log(`Isolated integration frontend: ${LOCAL_FRONTEND}; only loopback backend connections are permitted.`)
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); process.exit(0) })
