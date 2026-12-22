/**
 * Thin adapter over the service worker notification API.
 * Not unit-tested: it only works in a real installed PWA (checked by hand on the iPhone).
 */
export type Notifier = {
  /** 'unsupported' when the browser has no notifications (e.g. iPhone Safari tab, not installed). */
  permission(): NotificationPermission | 'unsupported'
  /** Must be called from a tap (iOS requires a user gesture). */
  requestPermission(): Promise<NotificationPermission | 'unsupported'>
  /** Shows `text` as the single app notification, or removes it when `text` is null. */
  show(text: string | null): Promise<void>
  /** Puts `count` on the home-screen icon, or removes the badge when it is 0. */
  badge(count: number): Promise<void>
}

const TAG = 'next-appointment'
const TITLE = 'Station Sallon'

function supported(): boolean {
  return typeof Notification !== 'undefined' && 'serviceWorker' in navigator
}

/** The registration once its worker is active; undefined if there is none or it takes over 4 seconds. */
async function activeRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  // `ready` never resolves when no worker is registered (dev server), so look for one first.
  if (!(await navigator.serviceWorker.getRegistration())) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, 4000)
  })
  return Promise.race([navigator.serviceWorker.ready, timeout]).finally(() => clearTimeout(timer))
}

export const browserNotifier: Notifier = {
  permission() {
    return supported() ? Notification.permission : 'unsupported'
  },

  async requestPermission() {
    if (!supported()) return 'unsupported'
    return Notification.requestPermission()
  },

  async show(text) {
    try {
      if (!supported() || Notification.permission !== 'granted') return
      const registration = await activeRegistration()
      if (!registration) return
      const shown = await registration.getNotifications({ tag: TAG })
      if (text === null) {
        shown.forEach((n) => n.close())
        return
      }
      // Same text already in Notification Center: leave it, do not buzz again.
      if (shown.some((n) => n.body === text)) return
      shown.forEach((n) => n.close())
      await registration.showNotification(TITLE, {
        body: text,
        tag: TAG,
        icon: './icon-192.png',
      })
    } catch (error) {
      console.warn(error)
    }
  },

  async badge(count) {
    try {
      // iOS shows the badge only for an installed app with notification permission.
      if (!('setAppBadge' in navigator)) return
      if (count > 0) await navigator.setAppBadge(count)
      else await navigator.clearAppBadge()
    } catch (error) {
      console.warn(error)
    }
  },
}
