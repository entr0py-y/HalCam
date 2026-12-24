/** A web page shouldn't ask for the microphone just to show off, so video is left to the phone. */
export class Recorder {
  silent = true
  recording = false
  seconds = 0
  async prepare() {}
  async start() { throw Object.assign(new Error('Video works on the phone'), { name: 'PhoneOnly' }) }
  frame() {}
  async stop() { return { seconds: 0, uri: '' } }
  close() {}
}
