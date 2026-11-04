/**
 * The camera under the Aadhaar capture flow, behind one small interface, so the flow works in two set-ups:
 *  - Expo Go: expo-camera; the server reads the text.
 *  - Our own development/production build: VisionCamera on the main (1x wide-angle) lens + Google ML Kit on the
 *    phone (visionEngine.tsx) — reads the card live, so the photo is taken by itself once everything is readable,
 *    and reads the photo again so the server can compare two independent readings.
 * No QR is read anywhere: every detail comes from the printed card.
 */
import React, { useImperativeHandle, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { isRunningInExpoGo } from 'expo';

import type { LiveLine } from './aadhaarLive';

export type TakenPhoto = { uri: string; width: number; height: number };

export type EngineHandle = {
  takePhoto(): Promise<TakenPhoto>;
};

export type EngineProps = {
  ref?: React.Ref<EngineHandle>;
  active: boolean;
  torch: boolean;
  /** Read text from the live picture (only engines with `live: true`). */
  readTextLive: boolean;
  onReady(): void;
  onText(lines: LiveLine[]): void;
};

export type CameraEngine = {
  View: (props: EngineProps) => React.ReactElement;
  /** Reads text live, so the flow can show a checklist and capture by itself. */
  live: boolean;
  usePermission(): { granted: boolean; request(): Promise<boolean> };
  /** Reads the text of a saved photo on the phone (ML Kit). Missing: only the server reads it. */
  readText?(uri: string): Promise<LiveLine[]>;
};

function ExpoEngineView({ ref, torch, onReady }: EngineProps) {
  const cam = useRef<CameraView>(null);
  useImperativeHandle(ref, () => ({
    async takePhoto() {
      if (!cam.current) throw new Error('The camera is not ready yet.');
      const p = await cam.current.takePictureAsync({ quality: 0.95, shutterSound: false });
      return { uri: p.uri, width: p.width, height: p.height };
    },
  }));
  return (
    <CameraView
      ref={cam}
      style={StyleSheet.absoluteFill}
      facing="back"
      // The sensor's own 4:3 shape shows the whole 1x view; filling a tall screen instead crops it and looks zoomed.
      ratio={Platform.OS === 'android' ? '4:3' : undefined}
      zoom={0}
      enableTorch={torch}
      animateShutter={false}
      onCameraReady={onReady}
    />
  );
}

export const expoEngine: CameraEngine = {
  View: ExpoEngineView,
  live: false,
  usePermission() {
    const [permission, request] = useCameraPermissions();
    return { granted: !!permission?.granted, request: async () => (await request()).granted };
  },
};

/** ML Kit on the phone when the native modules are in this build; expo-camera in Expo Go. */
export function bestEngine(): CameraEngine {
  if (isRunningInExpoGo()) return expoEngine;
  try {
    // Loaded only outside Expo Go: VisionCamera and ML Kit are native modules that Expo Go doesn't contain.
    return require('./visionEngine').visionEngine as CameraEngine;
  } catch {
    return expoEngine;
  }
}
