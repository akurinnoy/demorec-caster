import { describe, it, expect } from 'vitest';
import { parseDisplayDeviceIndex } from '../src/recorder.js';

describe('Screen Recorder & Device Parser', () => {
  const sampleMacOutput = `
[AVFoundation indev @ 0x7604c30180] AVFoundation video devices:
[AVFoundation indev @ 0x7604c30180] [0] MacBook Pro Camera  [uid:6C707041-05AC-0010-0008-000000000001]
[AVFoundation indev @ 0x7604c30180] [1] MacBook Pro Desk View Camera  [uid:6C707041-05AC-0010-0008-000000000002]
[AVFoundation indev @ 0x7604c30180] [2] Capture screen 0
[AVFoundation indev @ 0x7604c30180] [3] Capture screen 1
[AVFoundation indev @ 0x7604c30180] [4] Capture screen 2
[AVFoundation indev @ 0x7604c30180] AVFoundation audio devices:
[AVFoundation indev @ 0x7604c30180] [0] MacBook Pro Microphone  [uid:BuiltInMicrophoneDevice]
`;

  it('should accurately extract device index 2 for screen 0', () => {
    const index = parseDisplayDeviceIndex(sampleMacOutput, 0);
    expect(index).toBe('2');
  });

  it('should accurately extract device index 3 for screen 1', () => {
    const index = parseDisplayDeviceIndex(sampleMacOutput, 1);
    expect(index).toBe('3');
  });

  it('should fallback to first Capture screen device if exact screen number is missing', () => {
    const customOutput = `
[0] FaceTime HD Camera
[5] Capture screen
`;
    const index = parseDisplayDeviceIndex(customOutput, 99);
    expect(index).toBe('5');
  });

  it('should throw an error if no capture screen device exists', () => {
    const camerasOnly = `
[0] MacBook Pro Camera
[1] Desk View Camera
`;
    expect(() => parseDisplayDeviceIndex(camerasOnly, 0)).toThrow(
      /No AVFoundation screen capture device found/
    );
  });
});
