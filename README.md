# Mindful Breather

A browser-based guided breathing timer. This edition does not redistribute the original ambient music.

## Local setup

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5070. To add music, set VITE_AMBIENT_AUDIO_URL to a local or hosted track you have permission to use. Live voice generation needs your own DEEPGRAM_API_KEY on the server; never expose the key in client code.
