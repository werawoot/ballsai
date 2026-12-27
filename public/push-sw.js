// The training reminder on the phone (ADR-017 decision 21, sql/129). A push carries nothing: the words were put in
// this file's address by lib/training/reminder.ts, in the reader's language, when they turned it on.
// It keeps no page and no file, so a phone can never be stuck on an old version of the app.
const words = new URL(self.location.href).searchParams

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

// Always shown at once: a browser takes the permission away from a site that receives a push and shows nothing. One
// tag, so a new reminder takes the place of an old one still unread; renotify makes it heard again.
self.addEventListener('push', event => event.waitUntil(self.registration.showNotification(words.get('title') || 'DOENSAI', {
  body: words.get('body') || '', icon: '/brand/app-192.png', tag: 'training', renotify: true, lang: words.get('lang') || 'th',
})))

self.addEventListener('notificationclick', event => {
  event.notification.close()
  // A new window even when the app is open: a tab in the middle of a session is not taken away. /reminded finds whose
  // training it was about.
  event.waitUntil(self.clients.openWindow('/reminded'))
})
