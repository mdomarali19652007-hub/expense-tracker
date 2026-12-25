import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { Photo } from './ai-entry';

/** Long side in pixels. Small print on a receipt is still readable, and it uploads quickly. */
const MAX_SIDE = 1600;

/** `message` is written for the user. */
export class PhotoError extends Error {}

/** Opens the camera or the phone's photo picker. Null when the user backs out. */
export async function getPhoto(from: 'camera' | 'library'): Promise<Photo | null> {
  if (from === 'camera') {
    // Choosing from the library needs no permission: the phone only hands over what's picked.
    const { granted, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      throw new PhotoError(
        canAskAgain ? 'Tally needs the camera to take a photo.' : 'The camera is turned off for Tally. Allow it in your phone’s settings, or choose a photo instead.',
      );
    }
  }
  const open = from === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  return prepare(await open({ mediaTypes: 'images' }));
}

/** Android may close the app while the camera is open. The photo is handed over on the next start. */
export async function recoverPhoto(): Promise<Photo | null> {
  if (Platform.OS !== 'android') return null;
  const result = await ImagePicker.getPendingResultAsync();
  return result && 'canceled' in result ? prepare(result) : null;
}

/** Shrinks it and re-saves it as a JPEG, which also leaves out hidden details such as the location. */
async function prepare(result: ImagePicker.ImagePickerResult): Promise<Photo | null> {
  if (result.canceled) return null;
  try {
    const image = await ImageManipulator.manipulate(result.assets[0].uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE }).renderAsync();
    const { uri, width, height, base64 } = await image.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
    if (!base64) throw new Error('No image data');
    return { uri, width, height, base64: base64.replace(/^data:[^,]*,/, '') };
  } catch {
    throw new PhotoError('Couldn’t open that photo. Try another one.');
  }
}
