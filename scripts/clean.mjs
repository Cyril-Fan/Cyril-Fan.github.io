import { rm } from 'node:fs/promises'
// Generated build output only. Do not touch node_modules, content or local work.
for (const name of ['.astro', 'dist']) {
  await rm(new URL('../' + name, import.meta.url), { recursive: true, force: true })
}
