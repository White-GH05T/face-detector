# Local Face Detector

Find faces in a photo or on your camera, then blur, pixelate or cover them before you share. Everything runs in your browser: photos are never uploaded.

**Live:** [face-detector.abdrahman.in](https://face-detector.abdrahman.in)

## Features

- **Photo or camera:** drop, choose or paste a photo, or use your webcam live.
- **Hide faces:** blur, pixelate or cover them, and adjust the strength.
- **Leave people out:** tap a face to skip it, for example to blur everyone except yourself.
- **Sensitivity slider:** catch more faces, or skip doubtful ones.
- **Group photos:** larger photos are also scanned in overlapping tiles, so smaller faces are found too.
- **Clean saves:** saved images contain no EXIF data, so the GPS location and camera details are removed.
- **Offline:** works with no connection after the first visit, and can be installed as an app.

## How it stays local

- Face detection uses [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector) BlazeFace (short range), a 230 KB model. It runs on your device through WebAssembly, on the GPU when it can.
- The engine and the model are served from this site. They are fetched once at build time, and the page loads nothing from any other server.
- A strict `Content-Security-Policy` (`connect-src 'self'`) blocks connections to any other host, so the page can't send your photo anywhere, even by mistake.
- No analytics, no cookies and no outside fonts.

It **detects** faces, but it does not **recognise** who they are.

## Run locally

```bash
npm install
npm run build
npx serve dist
```

## Deploy

This repo deploys to Vercel as is: `vercel.json` sets the build and the security headers.

## License

MIT © Abdul Rahman M. BlazeFace and MediaPipe are © Google, Apache 2.0.
