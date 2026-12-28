import { readFileSync } from 'node:fs'

// Read from the apps themselves, so nothing else can fall behind. Used by both Vite configs.
const find = (file: string, what: RegExp) => what.exec(readFileSync(new URL(file, import.meta.url), 'utf8'))![1]
export const versions = () => ({
  android: find('./android/app/build.gradle', /versionName "(.+?)"/),
  iphone: find('./ios/HalCam.xcodeproj/project.pbxproj', /MARKETING_VERSION = (.+?);/),
})
