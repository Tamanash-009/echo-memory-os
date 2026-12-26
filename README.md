# ECHO · Personal Memory OS

Save a note, PDF, screenshot or bookmark. Ask what you learned weeks later and jump from a result to the passage you saved.

![ECHO on first launch, showing the orange waveform above the empty knowledge graph and note composer](docs/preview.jpg)

## Try it with your own notes

1. Choose **New note** and write about something you learned. Set the date to the month you learned it.
2. Add a second source on the same subject. Give both sources a shared tag and explore the connection in **Knowledge graph**.
3. Open **Search** with Ctrl K or ⌘ K. Include a time range in your question, such as “What did I learn about machine learning three months ago?” Open a citation to inspect the original passage.

Every library starts empty. Your notes, attachments and collections live in IndexedDB in the current browser profile. A new domain, browser or Android installation opens a separate library.

## What runs on your device

| Feature | How it works |
| --- | --- |
| Import | PDF.js extracts selectable PDF text. Tesseract reads English text in screenshots. Bookmarks keep the URL and any excerpt you add. |
| Search | A Web Worker runs MiniLM and pgvector through PGlite. Keyword matching remains available if the model cannot load. |
| Answers | Results cite saved passages. Browsers that support Gemini Nano can also generate an on-device summary. |
| Conflicts | ECHO flags possible numerical and wording disagreements for review. Always check the originals. |
| Offline access | After the first online visit, open **Settings → Storage → Save tools offline** before disconnecting. The Android build bundles the tools. |

**Moving a library** · Use **Settings → Storage → Encrypted backup** on the original device and restore the file on the new one. Keep the passphrase separately. Clearing site data erases both the current library and its local recovery copy. Encrypted archives are limited to 60 MiB.

## Run locally

Use Node.js 24 and npm. The web app requires no credentials or external database.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For an offline test, serve the production export from the root of a dedicated localhost origin or an HTTPS domain.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the recall, conflict and backup tests. |
| `npm run typecheck` | Check the TypeScript source. |
| `npm run build` | Generate the offline-capable web app in `out/`. |
| `npm run bundle` | Build the web app and copy the shared assets into the Android and backup server projects. |

## Deploy to Vercel

Import the repository root as a project. [vercel.json](vercel.json) runs `npm ci` and `npm run build`, then publishes `out/` as a static site. Keep the root directory at the repository root. No environment variables are required. Use the stable production domain for your library, since each preview URL has separate browser storage.

## Android and optional backups

- **Android** · Run `npm run bundle`, then open [EchoAndroid](EchoAndroid) in Android Studio with JDK 17, Gradle 8.13 and SDK 36. Run `gradle :app:assembleDebug` from that folder to build the preview app. Provide your own signing configuration for a release.
- **Private backup server** · The [separate deployment guide](EchoServer/README.md) covers Redis, the encrypted archive API, worker and monitoring. The static web deployment does not run this service. Users choose when to upload an archive.

Third-party software and model notices are in [notices](notices/).
