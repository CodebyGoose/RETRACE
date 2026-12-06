import { defineConfig } from '@playwright/test'
export default defineConfig({
 testDir:'./tests/integration',testMatch:'*.e2e.spec.mjs',workers:1,retries:0,timeout:180000,
 expect:{timeout:15000},outputDir:'.integration/checkpoint6/browser-artifacts',
 reporter:[['list'],['json',{outputFile:'.integration/checkpoint6/browser-results.json'}]],
 use:{baseURL:'http://127.0.0.1:5179',channel:'chrome',headless:true,viewport:{width:1440,height:1000},trace:'off',screenshot:'only-on-failure',serviceWorkers:'block'},
})
