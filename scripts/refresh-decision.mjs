import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export function fingerprint(friends, contributions) {
  const {dataHash, dataThrough, light, dark} = contributions
  return createHash('sha256').update(JSON.stringify({
    dataHash, dataThrough, light, dark,
    feeds: friends.feeds.map(({source,status,articles}) => ({source,status,articles}))
  })).digest('hex')
}

export function shouldPublish(event, sha, live, hash) {
  if (event !== 'schedule') return true
  // A scheduled build may only update the release already on Pages.
  return !!sha && live?.deployedCommit === sha && live.snapshotHash !== hash
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const json = async path => JSON.parse(await readFile(path, 'utf8'))
  const hash = fingerprint(await json('src/assets/friend-feeds.json'), await json('src/assets/contributions.json'))
  const {GITHUB_SHA:sha,GITHUB_EVENT_NAME:event,GITHUB_OUTPUT} = process.env
  let live
  if (event === 'schedule') {
    const r = await fetch('https://cyril-fan.top/data/cms-release.json?v=' + Date.now(), {signal:AbortSignal.timeout(15000)})
    if (!r.ok) throw new Error('Cannot verify the live release')
    live = await r.json()
  }
  const publish = shouldPublish(event,sha,live,hash)
  if (publish) {
    const path = 'public/data/cms-release.json'
    let marker = {}
    try { marker = await json(path) } catch (e) { if(e.code !== 'ENOENT') throw e }
    await writeFile(path,JSON.stringify({...marker,snapshotHash:hash})+'\n')
  }
  await appendFile(GITHUB_OUTPUT,'publish='+publish+'\nsnapshot='+hash+'\n')
  console.log(publish ? 'Building verified snapshot' :
    live?.deployedCommit !== sha ? 'Skipping refresh: this revision is not live' :
    'No data changes for the current release')
}
