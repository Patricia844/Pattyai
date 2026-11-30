self.addEventListener("install", (event) => {
  event.waitUntil(caches.open("pattyai-v1").then((cache) => cache.addAll(["/", "/index.html"])))
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request).then((cached) => cached || caches.match("/")))
  )
})

self.addEventListener("push", (event) => {
  let payload = {
    title: "PattyAI · Daily tech briefing",
    body: "Your latest technology news is ready.",
    url: "/",
  }
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() }
    } catch {
      payload.body = event.data.text()
    }
  }

  event.waitUntil(Promise.all([
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/pattyai-icon.svg",
      tag: "pattyai-daily-briefing",
      data: { url: payload.url },
    }),
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({ type: "pattyai-daily-news-updated" }))
    }),
  ]))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const firstClient = clients.find((client) => client.url)
      const target = new URL(event.notification.data?.url || "/", self.location.origin)
      const safeTarget = target.origin === self.location.origin ? target.href : self.location.origin
      if (firstClient) {
        return firstClient.navigate(safeTarget).then((client) => {
          if (!client) return self.clients.openWindow(safeTarget)
          client.postMessage({ type: "pattyai-open-daily-news" })
          return client.focus()
        })
      }
      return self.clients.openWindow(safeTarget)
    })
  )
})
