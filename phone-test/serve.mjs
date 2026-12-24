// Serves the test page to a USB-connected phone and records its results.
// Run: node serve.mjs   then: adb reverse tcp:8787 tcp:8787
import http from 'node:http'
import { readFile, appendFile } from 'node:fs/promises'

const page = new URL('./index.html', import.meta.url)
const results = new URL('./results.jsonl', import.meta.url)

http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/report') {
    let body = ''
    for await (const chunk of req) if ((body += chunk).length > 100_000) return req.destroy()
    try {
      const line = JSON.stringify({ at: new Date().toISOString(), ...JSON.parse(body) })
      await appendFile(results, line + '\n'); console.log(line); res.writeHead(204).end()
    } catch { res.writeHead(400).end() }
  } else if (req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(await readFile(page))
  } else res.writeHead(404).end()
}).listen(8787, '127.0.0.1', () => console.log('http://localhost:8787'))
