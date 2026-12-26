const cacheName="lifeline-offline-v3";
const root=self.registration.scope;
const url=path=>new URL(path,root).href;
const offline=url("offline.html");
const languageFile=url("assets/response/i18n.js");
const icons=["192","512"].map(n=>url("assets/response/icon-"+n+".png"));
self.addEventListener("install",event=>event.waitUntil(
  caches.open(cacheName).then(cache=>cache.addAll([offline,languageFile,...icons])).then(()=>self.skipWaiting())
));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith("lifeline-offline-")&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET"||!request.url.startsWith(root))return;
  if(request.url===languageFile)event.respondWith(fetch(request).catch(()=>caches.match(languageFile)));
  else if(icons.includes(request.url))event.respondWith(caches.match(request).then(r=>r||fetch(request)));
  else if(request.mode==="navigate")event.respondWith(fetch(request).catch(()=>caches.match(offline)));
});
self.addEventListener("push",event=>event.waitUntil(self.registration.showNotification("Lifeline",{
  body:"A community update is waiting in your dashboard.",icon:icons[0],tag:"lifeline-inbox"
})));
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow(url("dashboard.html#inboxTitle")));
});
