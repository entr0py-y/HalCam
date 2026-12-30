# HalCam

**[Play with it and download it at halcam.sylk.monster](https://halcam.sylk.monster)**

A camera app for Android and iPhone that turns your phone into a 2000s digicam. Pick a film, press the shutter, and the photo comes out finished.

- Eleven looks: SILVER, VGA, POCKET, TAPE, SUNBURN, LILAC, BLEACH, NOIR, BLUSH, ICE and COPPER, live in the viewfinder
- FRAME: camcorder writing on the picture, a black film border round it, or both
- Make your own film with seven sliders, in the camera or on a photo you already took, and send it to a friend as a short code
- STRIP: one press, four shots, one photobooth strip with the date on it
- DOUBLE: two shots melted into one photo, with the first one showing through while you line up the second
- Tap to focus, slide up or down on the screen for brightness
- Light streaks around lamps at night, like an old CCD sensor
- Photos and video with sound, five quality levels, 16:9 or 4:3
- Date stamp burned into the picture, with a clock you can set to any day
- Binning a photo deletes it from the phone's gallery too (iPhones ask first)
- Roll: change the look, strength, quality or date afterwards, from the untouched original
- Zoom wheel, spirit level, grids, flash, slow flash (the room smears, your friend stays sharp), self-timer, volume-button shutter
- No account, no server, works offline. When there is internet, it looks at the website to see if a newer version is out, and sends nothing about you

![SILVER](design/looks/silver.jpg)

## Build

Needs Node 24+, Android Studio, and a phone with Android 10 or newer connected by USB.

```
npm install
npm run phone   # build and install on the phone
npm run apk     # only build the APK
npm run dev     # then open /lab.html to tune the looks
```

`android/gradle.properties` points at Android Studio's Java on macOS. Change `org.gradle.java.home` on other systems.

## iPhone

Works on iOS 15 and newer, so an iPhone SE from 2016 is fine. GitHub builds it: open the newest [iPhone app run](https://github.com/entr0py-y/HalCam/actions/workflows/iphone.yml), download `HalCam-iPhone`, and install the `HalCam.ipa` inside with [Sideloadly](https://sideloadly.io) and your own Apple ID. With a free Apple ID it has to be installed again every 7 days. Photos and settings stay.

With Xcode, run `npm run ios:web`, then open `ios/HalCam.xcodeproj`.

React, TypeScript and WebGL2 inside Capacitor, with a small Java plugin. See [PLAN.md](PLAN.md) for how it fits together.
