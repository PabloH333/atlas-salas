/* El caché persistente contiene el lector de entrada y archivos cifrados. */
"use strict";
const version="d41c3a66ce4de3",base=new URL(self.registration.scope);
const cacheNombre="salas-movil-"+version,enc=new TextEncoder();
const tipos={html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",json:"application/json",css:"text/css; charset=utf-8",
 svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",gif:"image/gif",webp:"image/webp",woff2:"font/woff2",
 mp4:"video/mp4",mp3:"audio/mpeg",ogg:"audio/ogg",txt:"text/plain"};
const origen=["./","entrar.html","codigo.html","dispositivo.js","dispositivo.bin","ingreso.js","acceso.js","manifest.webmanifest","icono.png","icono-192.png","geist.woff2","archivo.woff2"];
// Los iconos y las fuentes nunca deben bloquear la primera entrada en Safari.
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
let precarga;
async function guardarEntrada(){
 const c=await caches.open(cacheNombre);
 await Promise.allSettled(origen.map(async p=>{
  const u=new URL(p,base);
  if(!await c.match(u))await c.add(new Request(u,{cache:"reload"}))
 }))
}
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 await self.clients.claim();
 for(const nombre of await caches.keys().catch(()=>[]))if(nombre.startsWith("salas-movil-")&&nombre!==cacheNombre)await caches.delete(nombre).catch(()=>{})
})()));
function credencial(valor){
 return new Promise((ok,fallo)=>{
  const peticion=indexedDB.open("atlas-salas-movil",1);
  peticion.onupgradeneeded=()=>peticion.result.createObjectStore("dispositivo");
  peticion.onerror=()=>fallo(peticion.error);
  peticion.onsuccess=()=>{
   const db=peticion.result,tx=db.transaction("dispositivo",valor===undefined?"readonly":"readwrite"),b=tx.objectStore("dispositivo");
   const q=valor===undefined?b.get("lector"):valor===null?b.delete("lector"):b.put(valor,"lector");
   tx.oncomplete=()=>{db.close();ok(q.result)};
   tx.onabort=()=>{db.close();fallo(tx.error)}
  }
 })
}
async function obtener(nombre){
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(nombre)));
 const id=Array.from(hash,v=>v.toString(16).padStart(2,"0")).join("");
 const url=new URL("p/"+id.slice(0,2)+"/"+id+".bin?v="+version,base);
 const cache=await caches.open(cacheNombre).catch(()=>null);
 let respuesta=cache&&await cache.match(url).catch(()=>null);
 if(!respuesta){
   try{respuesta=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer"})}
   catch{throw Error("sin-red")}
   if(!respuesta.ok)throw Error("Falta un recurso de Atlas");
   if(cache)try{await cache.put(url,respuesta.clone())}catch{}
 }
 return new Uint8Array(await respuesta.arrayBuffer())
}
async function abrir(nombre,acceso){
 const b=await obtener(nombre);
 return crypto.subtle.decrypt({name:"AES-GCM",iv:b.subarray(0,12),additionalData:enc.encode(nombre)},acceso,b.subarray(12))
}
const dispositivo=()=>credencial();
self.addEventListener("message",e=>{
 if(!e.ports[0]||!e.source?.url.startsWith(base.href))return;
 e.waitUntil(precarga||(precarga=guardarEntrada().catch(()=>{})));
 e.waitUntil((async()=>{
  let motivo="almacenamiento";
  try{
   if(e.data.tipo==="vincular"){
    const k=e.data.acceso;
    motivo="enlace";
    if(new TextDecoder().decode(await abrir("control",k))!=="ATLAS-SALAS-1")throw Error();
    motivo="almacenamiento";
    await credencial(k)
   }else if(e.data.tipo==="preparar"){
    if(!await dispositivo())throw Error();
    motivo="red";
    await obtener("index.html")
   }else if(e.data.tipo==="salir"){
    await credencial(null)
   }
   e.ports[0].postMessage({ok:true,activo:!!(await dispositivo()),version})
  }catch(err){e.ports[0].postMessage({ok:false,motivo:err.message==="sin-red"?"red":motivo})}
 })())
});
async function recurso(req,nombre){
 try{
   const k=await dispositivo();
   // Evita el bucle portada → libro → portada si Safari sólo ve el acceso en la pestaña.
   if(!k)return req.mode==="navigate"?Response.redirect(new URL("leer.html",base).href):new Response("",{status:403});
   const ext=nombre.split(".").pop(),datos=await abrir(nombre,k);
   const h={"Content-Type":tipos[ext]||"application/octet-stream","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
   if(ext==="html")h["Content-Security-Policy"]="default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; frame-ancestors 'self'";
   if(["html","js","css","svg","json","txt"].includes(ext)){
     const flujo=new Blob([datos]).stream().pipeThrough(new DecompressionStream("gzip"));
     const contenido=await new Response(flujo).arrayBuffer();
     h["Content-Length"]=String(contenido.byteLength);
     return new Response(contenido,{headers:h})
   }
   const rango=req.headers.get("Range")?.match(/^bytes=(\d+)-(\d*)$/);
   if(rango){
     const ini=Number(rango[1]),fin=Math.min(datos.byteLength-1,rango[2]?Number(rango[2]):Infinity);
     if(ini>fin)return new Response(null,{status:416});
     h["Content-Range"]="bytes "+ini+"-"+fin+"/"+datos.byteLength;
     h["Accept-Ranges"]="bytes";h["Content-Length"]=String(fin-ini+1);
     return new Response(datos.slice(ini,fin+1),{status:206,headers:h})
   }
   h["Content-Length"]=String(datos.byteLength);
   return new Response(datos,{headers:h})
 }catch(error){
   if(error.message==="sin-red"&&req.destination==="image"){
     return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360" viewBox="0 0 300 360"><rect width="300" height="360" fill="#eaf3ee"/><path d="M75 199 116 102h21l-41 97zm32 0 41-97h21l-41 97zm32 0 37-84 10 23-25 61zm33 0 19-44 20 44z" fill="#123b34"/><text x="150" y="243" font-family="sans-serif" fill="#123b34" text-anchor="middle" font-size="16">Imagen sin descargar</text></svg>',{headers:{"Content-Type":"image/svg+xml","Cache-Control":"no-store"}})
   }
   if(req.mode==="navigate")return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:18px system-ui;margin:10vw">Atlas no ha podido cargar esta página. Conecta el dispositivo y <a href="'+base.href+'leer.html">vuelve a entrar</a>.</p>',{status:503,headers:{"Content-Type":"text/html; charset=utf-8"}});
   return new Response("",{status:503})
 }
}
self.addEventListener("fetch",e=>{
 const url=new URL(e.request.url);
 if(e.request.method!=="GET"||!url.href.startsWith(base.href))return;
 const ruta=decodeURIComponent(url.pathname.slice(base.pathname.length));
 if(ruta.startsWith("libro/")){
   if(e.request.mode==="navigate")e.waitUntil(precarga||(precarga=guardarEntrada().catch(()=>{})));
   e.respondWith(recurso(e.request,ruta.slice(6)||"index.html"));return
 }
 if(!ruta||ruta==="index.html"||origen.includes(ruta)){
   e.respondWith(caches.open(cacheNombre).then(c=>c.match(new URL(ruta==="index.html"||!ruta?"./":ruta,base))).catch(()=>null).then(r=>r||fetch(e.request)))
 }
});
