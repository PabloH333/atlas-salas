"use strict";
(()=>{
const directo=window.lectorDirecto;
const $=s=>document.querySelector(s),sw=directo?null:navigator.serviceWorker,enc=new TextEncoder(),version="534de401abc82d";
const recuperar=location.search.includes("recuperar");
const instalada=navigator.standalone===true||matchMedia("(display-mode: standalone)").matches;
if(instalada&&!directo&&!recuperar&&!location.hash.startsWith("#salas.")){
 location.replace("iphone.html");return
}
let inicio=location.hash,pendiente="",ocupado=false;
const sinPase=()=>history.replaceState(null,"",location.pathname);
if(!inicio.startsWith("#salas."))sinPase();
const escaner=directo&&window.escanerSalas?.(abrir);
const mensajes={
 navegador:"Abre esta dirección en Safari actualizado y en una pestaña normal.",
 almacenamiento:"El navegador no ha podido guardar el acceso. Comprueba los permisos de datos de sitios y el espacio disponible.",
 enlace:"Comprueba el enlace completo o escribe el código del ordenador.",
 codigo:"Revisa los cinco grupos del código. Los únicos números posibles son del 2 al 7.",
 red:"La descarga se ha interrumpido. Comprueba tu conexión y pulsa Volver a intentar.",
 inicio:"No se ha podido iniciar el lector. Vuelve a intentarlo en esta pestaña.",
 tiempo:"La conexión está tardando demasiado. Vuelve a intentarlo aquí."
};
function limite(p,ms=16000,motivo="tiempo"){
 let t;
 return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>no(Error(motivo)),ms)})]).finally(()=>clearTimeout(t))
}
async function controlar(){
 const registro=await sw.register("./sw.js",{scope:"./",updateViaCache:"none"});
 for(let i=0;i<100;i++){
   if(sw.controller&&!registro.installing&&!registro.waiting&&registro.active?.state==="activated")return;
   await new Promise(ok=>setTimeout(ok,110))
 }
 throw Error("inicio")
}
function fase(n,ayuda){
 escaner?.cerrar();
 document.body.classList.remove("escribir");
 $("#pegar").hidden=$("#manual").hidden=$("#enlace").hidden=$("#reintentar").hidden=true;
 $("#titulo").textContent="Atlas Salas";
 $("#ayuda").textContent=ayuda;
 $("#estado").textContent="Paso "+n+" de 4";
 $("#pasos").hidden=false;
 [...$("#pasos").children].forEach((el,i)=>el.classList.toggle("hecho",i<n))
}
// El acceso se comprueba y guarda en esta misma pestaña. El lector lee
// el mismo almacén al recibir cada petición, sin intercambio de mensajes.
function dispositivo(valor){
 return limite(new Promise((ok,no)=>{
   const fallo=()=>no(Error("almacenamiento"));
   const inicio=indexedDB.open("atlas-salas-movil",1);
   inicio.onupgradeneeded=()=>inicio.result.createObjectStore("dispositivo");
   inicio.onerror=inicio.onblocked=fallo;
   inicio.onsuccess=()=>{
     const db=inicio.result;
     try{
       const tx=db.transaction("dispositivo",valor?"readwrite":"readonly"),tabla=tx.objectStore("dispositivo");
       const peticion=valor?tabla.put(valor,"lector"):tabla.get("lector");
       tx.oncomplete=()=>{db.close();ok(peticion.result)};
       tx.onabort=()=>{db.close();fallo()}
     }catch{db.close();fallo()}
   }
 }),9000,"almacenamiento")
}
const bytes=t=>Uint8Array.from(atob(t.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
function descodificar(valor){
 const alfabeto="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",salida=new Uint8Array(16);
 let resto=0,bits=0,pos=0;
 if(valor.length!==26)throw Error("codigo");
 for(const c of valor){
  const n=alfabeto.indexOf(c);
  if(n<0)throw Error("codigo");
  resto=resto*32+n;bits+=5;
  if(bits>=8){bits-=8;salida[pos++]=resto>>bits;resto&=(1<<bits)-1}
 }
 if(resto!==0)throw Error("codigo");
 return salida
}
const limpiar=t=>t.toUpperCase().replace(/[\s\u200B-\u200D\uFEFF-]/g,"").replace(/0/g,"O").replace(/1/g,"I");
async function descargar(url){
 try{
   const r=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer"});
   if(!r.ok)throw Error();
   return r
 }catch{throw Error("red")}
}
async function recurso(nombre){
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(nombre)));
 const id=Array.from(hash,v=>v.toString(16).padStart(2,"0")).join("");
 const url=new URL("p/"+id.slice(0,2)+"/"+id+".bin?v="+version,location.href);
 if(directo)return new Uint8Array(await (await descargar(url)).arrayBuffer());
 const cache=await caches.open("salas-movil-"+version).catch(()=>null);
 let r=cache&&await cache.match(url).catch(()=>null);
 if(!r){
   r=await descargar(url);
   if(cache)try{await cache.put(url,r.clone())}catch{}
 }
 return new Uint8Array(await r.arrayBuffer())
}
async function vincular(valor){
 let pase,k;
 if(valor.includes("#")||valor.trim().startsWith("salas.")){
  const partes=valor.trim().split("#").pop().replace(/[\s\u200B-\u200D\uFEFF]/g,"").match(/^salas\.([\w-]{43})\.([\w-]{20,5000})$/);
  if(!partes)throw Error("enlace");
  k=await crypto.subtle.importKey("raw",bytes(partes[1]),"AES-GCM",false,["encrypt","decrypt"]);
  pase=partes[2]
 }else{
  const partes=valor.trim().split(".");
  if(partes.length>2||partes[1]&&!/^[\w-]{20,5000}$/.test(partes[1]))throw Error("codigo");
  const datos=descodificar(limpiar(partes[0]));
  const clave=await crypto.subtle.importKey("raw",datos,"AES-GCM",false,["unwrapKey"]);
  datos.fill(0);
  const sobre=new Uint8Array(await (await descargar("./dispositivo.bin")).arrayBuffer());
  if(sobre.length!==60)throw Error("red");
  try{
   k=await crypto.subtle.unwrapKey("raw",sobre.subarray(12),clave,{name:"AES-GCM",iv:sobre.subarray(0,12),additionalData:enc.encode("atlas-dispositivo-1")},"AES-GCM",false,["encrypt","decrypt"])
  }catch{throw Error("codigo")}
  pase=partes[1]
 }
 const control=await recurso("control");
 try{
  const d=await crypto.subtle.decrypt({name:"AES-GCM",iv:control.subarray(0,12),additionalData:enc.encode("control")},k,control.subarray(12));
  if(new TextDecoder().decode(d)!=="ATLAS-SALAS-1")throw Error()
 }catch{throw Error("enlace")}
 if(directo){
   // Esperar al cierre de la transacción antes de cambiar la dirección o mostrar el lector.
   await limite(dispositivo(k),5500).catch(()=>{});
   sinPase();return k
 }
 await dispositivo(k);
 sinPase();
 sessionStorage.removeItem("salas.arranque");
 sessionStorage.removeItem("salas.entrada");
 if(!pase)return;
 sessionStorage.setItem("salas.entrada",pase);
 try{
  const b=bytes(pase);
  const d=await crypto.subtle.decrypt({name:"AES-GCM",iv:b.slice(0,12),additionalData:enc.encode("atlas-paso-1")},k,b.slice(12));
  sessionStorage.setItem("salas.arranque",new TextDecoder().decode(d))
 }catch{}
}
function mostrar(codigo,manual=false){
 const corregir=!codigo||codigo==="codigo"||codigo==="enlace";
 document.body.classList.toggle("escribir",corregir);
 $("#pasos").hidden=true;
 $("#titulo").textContent=corregir?"Entra con tu código":"Abrir Atlas";
 $("#ayuda").innerHTML=corregir?"En tu ordenador, abre <strong>Código para el móvil</strong> y pulsa <strong>Mostrar mi código</strong>. Escríbelo aquí una sola vez.":"Tus lecturas siguen en el dispositivo.";
 $("#estado").textContent=codigo?mensajes[codigo]||mensajes.inicio:"";
 $("#reintentar").hidden=corregir;
 $("#manual").hidden=!corregir;
 $("#enlace").hidden=true;
 $("#pegar").hidden=!corregir;
 $("#pegar").textContent="Usar un enlace privado";
 if(escaner&&corregir){
   if(!manual){
     escaner.mostrar();
     if(codigo)$("#estado").textContent="No se ha podido validar el acceso. Escanea el QR desde esta pantalla."
   }else{
     $("#otra").hidden=false;$("#otra").textContent="Volver al escáner"
   }
 }
}
$("#otra").onclick=()=>{
 const manual=!$("#escaner").hidden;
 escaner.cerrar();mostrar(null,manual)
};
async function abrir(valor=""){
 if(valor)pendiente=valor;
 if(ocupado)return;
 ocupado=true;
 try{
  fase(1,"Preparando el lector…");
  if((!directo&&!sw)||!crypto.subtle||typeof DecompressionStream==="undefined")throw Error("navegador");
  if(directo){
   let k;
   if(!pendiente)k=await limite(dispositivo(),5500).catch(()=>null);
   if(pendiente)k=await limite(vincular(pendiente),25000);
   if(!k){mostrar();return}
   fase(2,"Abriendo Atlas en esta pestaña…");
   try{await directo(k,recurso,limite,fase)}
   catch(e){if(!pendiente&&e.name==="OperationError"){mostrar("codigo");return}throw e}
   pendiente="";
   return
  }
  try{sessionStorage.setItem("salas.prueba","1");sessionStorage.removeItem("salas.prueba");localStorage.getItem("atlas.salas.pareado")}catch{throw Error("almacenamiento")}
  if(!pendiente&&!await dispositivo()&&!pendiente){mostrar();return}
  if(pendiente){
    fase(2,"Validando el acceso en este dispositivo…");
    await limite(vincular(pendiente),25000);
    pendiente="";inicio="";$("#letras").value="";$("#cuenta").textContent="0 / 26"
  }
  fase(3,"Descargando la biblioteca. Las imágenes se cargarán al abrirlas.");
  await limite(controlar(),16000,"inicio");
  await limite(recurso("index.html"),45000);
  fase(4,"Abriendo tus lecturas…");
  location.replace("libro/"+inicio);
  setTimeout(()=>{if(!document.hidden){ocupado=false;mostrar("tiempo")}},18000)
 }catch(e){
   if(location.hash.startsWith("#salas."))sinPase();
   mostrar(mensajes[e.message]?e.message:"inicio")
 }
 finally{ocupado=false}
}
$("#pegar").onclick=()=>{
 const enlace=$("#enlace").hidden;
 $("#enlace").hidden=!enlace;$("#manual").hidden=enlace;
 $("#titulo").textContent=enlace?"Enlace privado":"Entra con tu código";
 $("#ayuda").innerHTML=enlace?"Pega el enlace de <strong>Atlas · Salas</strong> que copiaste en el ordenador.":"Abre <strong>Código para el móvil</strong> en tu ordenador y pulsa <strong>Mostrar mi código</strong>.";
 $("#estado").textContent="";
 $("#pegar").textContent=enlace?"Usar el código del ordenador":"Usar un enlace privado";
 $(enlace?"#codigo":"#letras").focus()
};
$("#letras").oninput=e=>{
 const campo=e.target;
 if(campo.value.includes(".")||campo.value.includes("#")){
   $("#cuenta").textContent="Acceso pegado";campo.type="password";return
 }
 campo.type="text";
 const v=limpiar(campo.value);
 if(campo.selectionStart===campo.value.length)campo.value=(v.match(/.{6}$|.{1,5}/g)||[]).join(" ");
 $("#cuenta").textContent=v.length+" / 26"
};
$("#manual").onsubmit=e=>{e.preventDefault();abrir($("#letras").value)};
$("#enlace").onsubmit=e=>{e.preventDefault();const codigo=$("#codigo").value;$("#codigo").value="";abrir(codigo||" ")};
$("#reintentar").onclick=()=>abrir();
addEventListener("hashchange",()=>{
 if(!location.hash.startsWith("#salas."))return;
 const valor=location.hash;
 abrir(valor)
});
if(inicio.startsWith("#salas.")){pendiente=inicio;inicio=""}
if(recuperar&&!pendiente)mostrar("inicio");else abrir()
})();
