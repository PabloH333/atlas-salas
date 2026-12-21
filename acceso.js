"use strict";
(()=>{
const $=s=>document.querySelector(s),form=$("form"),sw=navigator.serviceWorker;
const recuperar=location.search.includes("recuperar");
let inicio=location.hash,pendiente="",ocupado=false;
history.replaceState(null,"",location.pathname);
const mensajes={
 navegador:"Abre el enlace directamente en Safari actualizado, en una pestaña normal.",
 almacenamiento:"Safari no ha podido guardar el acceso. Comprueba que permites datos de sitios web y que hay espacio en el iPhone.",
 enlace:"El enlace está incompleto. Usa el QR del ordenador o pega el enlace privado completo.",
 red:"La descarga se ha interrumpido. Comprueba tu conexión y vuelve a intentarlo aquí.",
 inicio:"El navegador no ha iniciado el lector. Pulsa Volver a intentar para reactivar Atlas.",
 tiempo:"Está tardando demasiado. Puedes reintentarlo sin escanear el QR otra vez."
};
function limite(p,ms=16000){
 let t;
 return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>no(Error("tiempo")),ms)})]).finally(()=>clearTimeout(t))
}
const espera=()=>new Promise(ok=>setTimeout(ok,120));
async function controlar(){
 const registro=await sw.register("./sw.js",{scope:"./",updateViaCache:"none"});
 // ready puede quedarse pendiente si falla la instalación. Comprueba también
 // si Safari ya entregó el control antes de que se registrara el manejador.
 let intentos=0;
 while(!sw.controller||registro.installing||registro.waiting||registro.active?.state!=="activated"){
   if(registro.waiting)registro.waiting.postMessage({tipo:"activar"});
   if(++intentos>90)throw Error("inicio");
   if(intentos===30&&!registro.installing&&!registro.waiting)registro.update().catch(()=>{});
   await espera()
 }
}
function fase(n,ayuda){
 $("#pegar").hidden=form.hidden=$("#reintentar").hidden=true;
 $("#titulo").textContent="Atlas Salas";
 $("#ayuda").textContent=ayuda;
 $("#estado").textContent="Paso "+n+" de 4";
 $("#pasos").hidden=false;
 [...$("#pasos").children].forEach((el,i)=>el.classList.toggle("hecho",i<n))
}
async function pedir(tipo,acceso){
 const canal=new MessageChannel();
 try{
  return await limite(new Promise((ok,no)=>{
    canal.port1.onmessage=e=>e.data?.ok?ok(e.data):no(Error(e.data?.motivo||"inicio"));
    sw.controller.postMessage({tipo,acceso},[canal.port2])
  }),tipo==="preparar"?45000:14000)
 }finally{canal.port1.close()}
}
const bytes=t=>Uint8Array.from(atob(t.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
async function vincular(valor){
 const partes=valor.trim().split("#").pop().replace(/[\s\u200B-\u200D\uFEFF]/g,"").match(/^salas\.([\w-]{43})\.([\w-]{20,5000})$/);
 if(!partes)throw Error("enlace");
 const k=await crypto.subtle.importKey("raw",bytes(partes[1]),"AES-GCM",false,["encrypt","decrypt"]);
 await pedir("vincular",k);
 sessionStorage.removeItem("salas.arranque");
 sessionStorage.setItem("salas.entrada",partes[2]);
 // Entregar el progreso validado antes de iniciar la biblioteca. El pase
 // cifrado se conserva hasta que el lector confirme que lo ha aplicado.
 try{
  const b=bytes(partes[2]);
  const d=await crypto.subtle.decrypt({name:"AES-GCM",iv:b.slice(0,12),additionalData:new TextEncoder().encode("atlas-paso-1")},k,b.slice(12));
  sessionStorage.setItem("salas.arranque",new TextDecoder().decode(d))
 }catch{}
}
function mostrar(codigo){
 $("#pasos").hidden=true;
 $("#titulo").textContent=codigo?"Abrir Atlas":"Vincula este dispositivo";
 $("#ayuda").innerHTML="En el ordenador, abre <strong>Atlas · Salas</strong> y elige <strong>Menú → Abrir en el móvil</strong>. Escanea el QR con la cámara del móvil.";
 $("#estado").textContent=codigo?mensajes[codigo]||mensajes.inicio:"";
 $("#reintentar").hidden=!codigo||codigo==="enlace";
 $("#pegar").hidden=!!codigo&&codigo!=="enlace"&&!!pendiente;
 if(codigo&&codigo!=="enlace")$("#ayuda").textContent=pendiente?"El enlace se conserva en esta pestaña.":"Puedes volver a abrir la biblioteca desde aquí."
}
async function abrir(valor=""){
 if(valor)pendiente=valor;
 if(ocupado)return;
 ocupado=true;
 try{
  fase(1,"Preparando el lector…");
  if(!sw||!crypto.subtle||typeof DecompressionStream==="undefined")throw Error("navegador");
  try{sessionStorage.setItem("salas.prueba","1");sessionStorage.removeItem("salas.prueba");localStorage.getItem("atlas.salas.pareado")}catch{throw Error("almacenamiento")}
  await limite(controlar());
  fase(2,"Comprobando el acceso de este dispositivo…");
  if(!pendiente){
   const estado=await pedir("estado");
   if(!estado.activo&&!pendiente){mostrar();return}
  }
  if(pendiente){await vincular(pendiente);pendiente="";inicio=""}
  fase(3,"Descargando la biblioteca. Las imágenes se cargarán al abrirlas.");
  await pedir("preparar");
  fase(4,"Abriendo tus lecturas…");
  location.replace("libro/"+inicio);
  setTimeout(()=>{if(!document.hidden){ocupado=false;mostrar("tiempo")}},18000);
  return
 }catch(e){mostrar(e.message==="enlace"?"enlace":mensajes[e.message]?e.message:"inicio")}
 finally{ocupado=false}
}
$("#pegar").onclick=()=>{form.hidden=false;$("#pegar").hidden=$("#reintentar").hidden=true;$("#codigo").focus()};
form.onsubmit=e=>{e.preventDefault();const codigo=$("#codigo").value;$("#codigo").value="";abrir(codigo||" ")};
$("#reintentar").onclick=()=>abrir();
addEventListener("hashchange",()=>{
 if(!location.hash.startsWith("#salas."))return;
 const valor=location.hash;
 history.replaceState(null,"",location.pathname);
 abrir(valor)
});
if(inicio.startsWith("#salas.")){pendiente=inicio;inicio=""}
if(recuperar&&!pendiente)mostrar("inicio");else abrir()
})();
