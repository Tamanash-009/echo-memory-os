import { cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const assets = 'EchoAndroid/app/src/main/assets/echo'
const files = ['index.html', 'engine', 'echo.svg', 'icon192.png', 'icon512.png',
  'mask512.png', 'touch.png', 'manifest.webmanifest', 'toolkit.json']

// The app shell is inlined by offline.mjs. Android serves it from its own WebView.
await rm(assets, { recursive: true, force: true })
await mkdir(assets, { recursive: true })
for (const name of files) {
  await cp(join('out', name), join(assets, name), { recursive: true })
}
await cp('out/sw.js', 'EchoServer/sw.js')
