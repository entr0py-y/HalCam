# HalCam plan

Your phone, but it shoots like a 2003 digicam. You pick a camera, not a filter, and the photo comes out finished.

## What the references say

**The reel** ([link](https://www.instagram.com/p/DhFDNDms1_O/)) is a demo of an app called Kapi Cam. What makes it work:
- You choose a camera body, and the look follows from it.
- The look is icy CCD: pale skin, cyan shadows, blown highlights, hard sharpening.
- The date and time are stamped on the photo, with optional frames showing camera settings.

**Your recording and screenshot** are of [digicamfx.com](https://www.digicamfx.com/editor), a web editor. What to take from it:
- Grey bevelled buttons and a bitmap font. This is the right base for our UI.
- Two filter families, "swag" (warm, faded, colourful) and "goth" (cold, drained, black and white).
- Its CCD effect is a stack of bloom, lens reflection, noise, JPEG quality and JPEG sharpening. A colour filter alone won't look real.
- It only edits photos you already have. HalCam shoots them.

**Where the existing apps annoy people**

| App | Problem | What HalCam does |
|---|---|---|
| [Kapi Cam](https://apps.apple.com/us/app/id6740760807) | Reviews mention hanging, a small shutter button and the app switching away from the chosen camera. US prices go up to $89.99 a year or $149 lifetime. | Big shutter. Always reopens on your last camera. |
| Kapi Cam ([teardown](https://screensdesign.com/showcase/kapi-cam-y2k-ccd-camera)) | Two rows of tool icons in photo mode | Five controls on the shooting screen |
| [2000s Camera](https://apps.apple.com/us/app/id6756515485) | Reviews mention a hidden flip button, bugs and a paywall on taking photos | Flip has its own labelled button. Taking and saving photos is never locked |

## The cameras

Eight to start. The names are ours: real brand names (Canon, Nokia, iPhone) risk trademark trouble in the app stores.

| Family | Camera | Look | Based on |
|---|---|---|---|
| Digicam | SILVER | Icy CCD compact, hard sharpening, bloom | The reel, digicamfx "CCD" |
| Digicam | VGA | 2004 flip phone, purple noise, crunchy JPEG | digicamfx "Nokia" |
| Digicam | POCKET | First smartphones, hazy highlights | digicamfx "iPhone3gs" |
| Digicam | TAPE | MiniDV still, scan lines, colour bleed | New |
| Mood | SUNBURN | Gold sky, red shadows | "Nuke" |
| Mood | LILAC | Faded purple reblog | "2014" |
| Mood | BLEACH | Cold, metallic, drained | "Bleach Bypass" |
| Mood | NOIR | Crushed, grainy black and white | "B&W Clamped" |
| Digicam | BLUSH | Flip phone selfie: hot pink skin, deep blacks, coloured edges | A Kapi Cam reel, December 2026 |
| Digicam | ICE | Bright, teal whites, grey hair | The same reel |
| Digicam | COPPER | Brown shadows, cool highlights | The same reel |

First versions of the first eight already run in [design/looks.py](design/looks.py), with results in [design/looks](design/looks). They are starting points to tune, not final.

Each camera is a small recipe that runs in this order:

1. Shrink to the old camera's resolution. This removes the phone's own sharpness, so it matters most.
2. Colour curve and saturation
3. Bloom, and vertical light smear on bright spots
4. Noise
5. Over-sharpening
6. A real low-quality JPEG save
7. Date stamp

## Features

### Version 1: a camera you would actually use
- Live preview through the selected camera
- Shutter, flash, front/back flip, and a self-timer with a blinking red lamp
- Date stamp, with a clock you can set to any date, such as 2003
- Strength slider
- Roll with save and share, and undo when you bin a photo
- Use a photo you already have
- Originals kept, so a look can be changed later
- Shutter beeps, with a mute

### Version 2: what makes it HalCam
Ranked by how much each adds:

1. **Build your own camera.** Mix the recipe, name it, and send it to a friend as a link or QR code. It needs no server, because a recipe is only a few numbers.
2. **Happy accidents.** Small random shifts in white balance, light leaks and flash strength, so no two shots match.
3. **Party flash.** Bright face, dark background and hard falloff. The front camera flashes the screen white.
4. **Memory card mode.** 24 shots, then the card is full and you choose what stays.
5. **Playback export.** Share the photo as if it is showing on the camera's screen, battery icon and all.
6. **Roll dump.** Nine shots become one contact sheet.
7. **Night mode.** Green camcorder night vision.
8. **Bad video.** 15-second clips, low resolution and low frame rate, with muffled sound.
9. **Body colours.** Silver, pink, see-through purple.

### Later, only if people use it
- Shared party roll that unlocks the next morning. Needs accounts and a server.
- Volume button as shutter, and a home-screen widget. Both need the native app.

### Left out on purpose
AI poses, face reshaping, stickers, a social feed and sign-up. They are what makes the other apps crowded.

## UI

The app is the back of a silver digicam held sideways, fullscreen, landscape only.

- **Bottom left:** a wide 16:9 screen. The phone's camera hole hides in its black frame. Nothing sits to its left.
- **Above it:** logo, then QUALITY, GRID, FILM and MENU as small round engraved buttons.
- **Right:** shutter in the corner, photo / video / roll switch, spirit level, and the pad with the zoom wheel, FLIP and 16:9 around it.
- Every action has a sound and a strong haptic. Tune them in `src/sound.ts` and `src/haptics.ts`. Both stay quiet while recording.

## How it is built

An Android app for you and friends, shared as an APK file. The screens and filters are web code (Vite, React, TypeScript, WebGL2) inside a Capacitor app. A small Java plugin handles saving to the gallery, the volume-button shutter, the back button, the lens list and the selfie screen flash. No server.

```
src/engine/   recipes, WebGL passes, turning a frame into a photo
src/camera/   stream, lenses, flash, video recorder
src/roll/     saved shots, playback, editor
src/ui/       the camera body and icons
src/native.ts the bridge to android/.../HalPlugin.java
src/Shoot.tsx photo and video, camera picker, menu
lab.html      renders all eight cameras on one photo, for tuning
```

- `npm run phone` builds and installs on a phone connected by USB
- `npm run apk` only builds `android/app/build/outputs/apk/debug/app-debug.apk`
- `npm run dev`, then `/lab.html`, to tune the looks in `src/engine/recipes.ts`

## Build order

| Step | What | State |
|---|---|---|
| 0 | Camera and flash test on the phone | Done |
| 1 | Filter engine and eight cameras | Done, looks still to be tuned |
| 2 | Shoot screen: flash, flip, timer, date stamp, volume shutter, save to gallery | Done |
| 3 | Roll: change the look later, strength, quality, custom date, import, share, bin with undo | Done |
| 3b | Video with sound, quality levels, camera-style body, logo, fullscreen | Done |
| 4 | Version 2 features, in the order above | Next |
| 5 | iPhone | Only if wanted. Needs Xcode and a paid Apple developer account |

## Notes

- Needs Android 10 or newer.
- The APK is a debug build signed with this Mac's debug key. Updates install over it only if they are built on this Mac.
- At 16:9, photos are 1600 x 900, or 1920 x 1080 at FINE and SUPER. Videos are 960 x 540, or 1440 x 810.
- Video uses WebCodecs, not MediaRecorder, which dropped the start of clips while Android's encoder woke up (`src/camera/recorder.ts`).
- A home-made film's id is its own code (`src/engine/films.ts`), so old photos can be redone after the film is changed or deleted. Keep the order of `RECIPES`: codes point into it.
- FRAME is one number (`src/engine/frames.ts`): 1 is the camcorder's writing, 2 the border. It is drawn on the finished picture, so it stays sharp on every film. Videos only get the writing.
- One button goes through SINGLE, STRIP and DOUBLE. A double (`src/engine/double.ts`) waits for its second shot in memory, even while you look at the roll, but not if the app is closed. Both pictures are mixed before the film goes on, so the roll can redo it like any photo.
- Slow flash (`src/engine/slow.ts`) is a second press on the flash. It averages the live picture for 0.7 seconds, then fires the light and keeps only what the light reached sharp. If the light changed nothing, as in daylight, the middle stays sharp instead.
- The apps read `version.json` from the website (`src/update.ts`), which the website build writes from the apps' own version numbers. So deploy the website only together with the new files. 1.4 and older don't look.
- Brightness goes to the camera where it can take it, and to the engine where it can't, as on iPhones. The part the engine did is saved with the photo as `ev`.
- The website's update log is written by hand in `site/index.html`. Add each release at the top.
- Binning deletes from the phone too. Android waits 5 seconds for UNDO, or until the app is left. iPhones always ask first, so there is no UNDO there. An iPhone photo's `uri` is the list of its ids in Photos, because each edit adds a copy.
- Originals live inside the app. Uninstalling HalCam deletes them, but not the photos in the gallery.
- JPEG encoding must stay in the worker (`src/engine/encode.ts`). On the main thread it takes 4 seconds when the screen is still.
