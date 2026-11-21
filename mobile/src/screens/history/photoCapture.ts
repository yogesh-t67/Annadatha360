import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_SIDE = 1600;

/**
 * Takes a photo (or picks one) and shrinks it for a quick upload on rural networks.
 * Returns the file uri, null when the farmer cancelled, or 'denied' when the camera permission was refused.
 */
export async function getPhoto(source: 'camera' | 'gallery'): Promise<string | null | 'denied'> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return 'denied';
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > MAX_SIDE) {
      ctx.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    }
    return (await (await ctx.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri;
  } catch {
    return asset.uri; // resizing failed: send the original, the server shrinks it anyway
  }
}
