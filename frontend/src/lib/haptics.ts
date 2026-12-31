import { Capacitor } from '@capacitor/core'

/** A light tick under the finger, in the Android app only. Never waits and never fails: the tap matters more. */
export function lightTap() {
  if (Capacitor.getPlatform() !== 'android') return
  void import('@capacitor/haptics').then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light })).catch(() => {})
}
