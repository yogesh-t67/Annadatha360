/**
 * VisionCamera + Google ML Kit, all on the phone (no internet, no AI service). Uses the phone's MAIN back lens
 * (1x wide-angle) — not the telephoto or ultra-wide a multi-lens phone may otherwise pick — reads the card's text
 * from the live picture about four times a second (for the checklist and auto-capture), and reads the final photo
 * again at full resolution so the server can compare two independent readings.
 *
 * Needs our own build (VisionCamera and ML Kit are native modules): cameraEngine.bestEngine() only loads this file
 * outside Expo Go.
 */
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
  usePhotoOutput,
} from 'react-native-vision-camera';
import { processImageTextRecognition, useTextRecognition } from 'react-native-vision-camera-mlkit';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

import { LiveLine, linesFrom } from './aadhaarLive';
import type { CameraEngine, EngineProps } from './cameraEngine';

const EVERY_MS = 250; // how often a frame is read: smooth enough for the checklist, light on the battery

function VisionEngineView({ ref, active, torch, readTextLive, onReady, onText }: EngineProps) {
  // The main lens: sharp close-ups of a card. Falls back to the default back camera on single-lens phones.
  const wide = useCameraDevice('back', { physicalDevices: ['wide-angle'] });
  const anyBack = useCameraDevice('back');
  const device = wide ?? anyBack;
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.UHD_4_3, // ~12 MP: the printed number stays sharp after cropping
    containerFormat: 'jpeg',
    quality: 0.92,
    qualityPrioritization: 'quality',
  });
  const { textRecognition } = useTextRecognition({ language: 'LATIN' });

  // Shared with the camera thread: when a frame was last read, and whether to read at all.
  const lastRun = useMemo(() => createSynchronizable(0), []);
  const wanted = useMemo(() => createSynchronizable(true), []);
  useEffect(() => wanted.setBlocking(readTextLive), [wanted, readTextLive]);

  // Results come back to the app's thread through this (kept stable, pointing at the latest props).
  const latest = useRef(onText);
  latest.current = onText;
  const deliverText = useCallback((lines: LiveLine[]) => latest.current(lines), []);

  const frameOutput = useFrameOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      try {
        if (!wanted.getDirty()) return;
        const now = Date.now();
        if (now - lastRun.getDirty() < EVERY_MS) return;
        lastRun.setBlocking(now);
        scheduleOnRN(deliverText, linesFrom(textRecognition(frame, { outputOrientation: 'portrait' })));
      } finally {
        frame.dispose();
      }
    },
  });

  useImperativeHandle(ref, () => ({
    async takePhoto() {
      const file = await photoOutput.capturePhotoToFile({ enableShutterSound: false }, {});
      const uri = file.filePath.startsWith('file://') ? file.filePath : `file://${file.filePath}`;
      return { uri, width: file.width, height: file.height };
    },
  }));

  if (!device) return <></>;
  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={active}
      outputs={[frameOutput, photoOutput]}
      torchMode={torch ? 'on' : 'off'}
      resizeMode="cover"
      enableNativeTapToFocusGesture
      onStarted={onReady}
    />
  );
}

export const visionEngine: CameraEngine = {
  View: VisionEngineView,
  live: true,
  usePermission() {
    const { hasPermission, requestPermission } = useCameraPermission();
    return { granted: hasPermission, request: requestPermission };
  },
  async readText(uri: string) {
    return linesFrom(await processImageTextRecognition(uri, { language: 'LATIN' }));
  },
};
