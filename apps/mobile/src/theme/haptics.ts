import * as Haptics from 'expo-haptics';

import { getPlatformAdapter, type HapticDescriptor, type HapticName } from './platform';

async function playDescriptor(descriptor: HapticDescriptor): Promise<void> {
  if (descriptor.kind === 'selection') {
    await Haptics.selectionAsync();
    return;
  }

  if (descriptor.kind === 'notification') {
    const type =
      descriptor.style === 'error'
        ? Haptics.NotificationFeedbackType.Error
        : Haptics.NotificationFeedbackType.Success;
    await Haptics.notificationAsync(type);
    return;
  }

  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export async function triggerHaptic(name: HapticName): Promise<void> {
  try {
    const descriptor = getPlatformAdapter().hapticMap[name];
    await playDescriptor(descriptor);
  } catch {
    // Haptics must never throw or block interaction when unsupported or disabled by OS.
  }
}

export async function triggerLightHaptic(): Promise<void> {
  try {
    const descriptor = getPlatformAdapter().hapticMap.primaryTap;
    await playDescriptor(descriptor);
  } catch {
    // Haptics must never throw or block interaction when unsupported or disabled by OS.
  }
}
