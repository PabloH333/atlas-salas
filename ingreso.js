"use strict";
const $=s=>document.querySelector(s),form=$("form");
let inicio=location.hash;
history.replaceState(null,"",location.pathname);
async function pedir(tipo,acceso){
 const canal=new MessageChannel();
 return new Promise((ok,fallo)=>{
   const t=setTimeout(()=>fallo(new Error("Tiempo de espera agotado")),22000);
   canal.port1.onmessage=e=>{clearTimeout(t);ok(e.data)};
   navigator.serviceWorker.controller.postMessage({tipo,acceso},[canal.port2])
 })
}
async function entrar(valor){
 const partes=valor.trim().split("#").pop().match(/^salas\.([\w-]{43})\.([\w-]{20,5000})$/);
 if(!partes)throw Error();
 const bytes=Uint8Array.from(atob(partes[1].replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
 const k=await crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);
 if(!(await pedir("vincular",k)).ok)throw Error();
 sessionStorage.setItem("salas.entrada",partes[2]);
 location.replace("libro/")
}
function cerrar(mensaje=""){
 $("#titulo").textContent="Vincula este dispositivo";
 $("#ayuda").innerHTML="En el ordenador, abre <strong>Atlas · Salas</strong> y elige <strong>Menú → Abrir en el móvil</strong>. Escanea el QR con la cámara para traer tu biblioteca y continuar la lectura.";
 $("#estado").textContent=mensaje;
 $("#pegar").hidden=!form.hidden
}
$("#pegar").onclick=()=>{form.hidden=false;$("#pegar").hidden=true;$("#codigo").focus()};
form.onsubmit=async e=>{
 e.preventDefault();const codigo=$("#codigo").value;$("#codigo").value="";
 try{await entrar(codigo)}catch{cerrar("No se pudo vincular. Comprueba el enlace y la conexión.")}
};
async function arrancar(){
 if(!navigator.serviceWorker||!crypto.subtle||typeof DecompressionStream==="undefined")throw Error();
 await navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"});
 await navigator.serviceWorker.ready;
 if(!navigator.serviceWorker.controller)await new Promise(ok=>navigator.serviceWorker.addEventListener("controllerchange",ok,{once:true}));
 async function recibir(vinculo){
   try{await entrar(vinculo)}catch{cerrar("No se pudo abrir el enlace. Vuelve a escanear el QR con conexión.")}
 }
 addEventListener("hashchange",()=>{
   if(!location.hash.startsWith("#salas."))return;
   const vinculo=location.hash;
   history.replaceState(null,"",location.pathname);
   recibir(vinculo)
 });
 if(inicio.startsWith("#salas.")){
   const vinculo=inicio;inicio="";
   await recibir(vinculo)
 }else if((await pedir("estado")).activo)location.replace("libro/"+inicio);
 else cerrar()
}
arrancar().catch(()=>{$("#ayuda").textContent="Abre esta página en una versión reciente de Safari, Chrome o Edge con conexión y almacenamiento habilitado."});
