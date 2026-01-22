// ===== Utilidades base =====
const byId = id => document.getElementById(id);
function esc(s){
  return (s == null ? '' : String(s)).replace(/[&<>"']/g, function(m){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[m]);
  });
}

// Colores por estrato: 1=verde, 2=amarillo, 3=rojo, otro=gris
function colorEstrato(v){
  const s = String(v == null ? '' : v).toLowerCase().trim();
  const m = s.match(/([1-3])/); // acepta "estrato 3", "2", "3.0", etc.
  const n = m ? m[1] : '';
  if(n==='1') return '#00ff00';
  if(n==='2') return '#ffff00';
  if(n==='3') return '#ff0000';
  return '#808080';
}
function parseEstratoNum(v){
  const s = String(v==null? '': v).toLowerCase().trim();
  const m = s.match(/([1-3])/);
  if(!m) return '0';
  return m[1];
}

// Normaliza jurisdicción a número (1–11) desde número o romano
function jsToNum(v){
  if(v == null) return null;
  const s = String(v).trim().toUpperCase();
  if(!s) return null;

  const mapRomanToNum = {
    'I':1,'II':2,'III':3,'IV':4,'V':5,'VI':6,
    'VII':7,'VIII':8,'IX':9,'X':10,'XI':11
  };

  if(/^\d+$/.test(s)){
    const n = parseInt(s,10);
    if(n >= 1 && n <= 11) return n;
  }
  if(mapRomanToNum[s]) return mapRomanToNum[s];

  return null;
}

// (La dejamos por si luego quieres usar romanos en otro lado)
function toRoman(v){
  if(v==null) return '';
  const s = String(v).trim().toUpperCase();
  const map = {'1':'I','2':'II','3':'III','4':'IV','5':'V','6':'VI','7':'VII','8':'VIII','9':'IX','10':'X','11':'XI'};
  return map[s] || s;
}

// Parser WKT (POINT, POLYGON, MULTIPOLYGON - primer anillo)
function parseWKT(wkt){
  const s=(wkt||'').trim();
  let m=s.match(/^POINT\s*\(\s*([-+\d\.]+)\s+([-+\d\.]+)\s*\)$/i);
  if(m){ return {type:'Point', lon:parseFloat(m[1]), lat:parseFloat(m[2])}; }
  m=s.match(/^POLYGON\s*\(\((.+?)\)\)/i);
  if(m){ const ring=m[1].split(',').map(p=>p.trim().split(/\s+/).map(Number)); return {type:'Polygon', ringLonLat:ring}; }
  m=s.match(/^MULTIPOLYGON\s*\(\(\((.+?)\)\)\s*(?:,.*)?\)$/i);
  if(m){ const ring2=m[1].split(',').map(p=>p.trim().split(/\s+/).map(Number)); return {type:'Polygon', ringLonLat:ring2}; }
  return null;
}

// ===== Mapa =====
const map = L.map('map').setView([19.54,-96.92],8);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
const capaEstratos = L.geoJSON(null,{style:() => ({color:'#444',weight:1,fillColor:'#222',fillOpacity:.25})}).addTo(map);
const capaPuntos = L.layerGroup().addTo(map);

// Jurisdicciones 1–11 como números
const jurisList = [1,2,3,4,5,6,7,8,9,10,11];
const kpiJur = byId('kpiJur');
if(kpiJur){
  // Botón "Todas"
  const cardAll = document.createElement('div');
  cardAll.className = 'card';
  cardAll.innerHTML = `<button class="btn btn-jur active" data-jur="all">Todas</button>`;
  kpiJur.appendChild(cardAll);

  jurisList.forEach(n=>{
    const div = document.createElement('div');
    div.className = 'card';
    div.innerHTML = `<button class="btn btn-jur" data-jur="${n}">Juris ${n}</button>`;
    kpiJur.appendChild(div);
  });
}

// ===== Estado en memoria =====
let rowsData=[];          // filas con geometría
let filteredIdxs=[];      // índices mostrados en la lista
let estratoTotalsGlobal = { '1':0,'2':0,'3':0,'0':0 };
let estratoTotalsByJur = {}; // { '1': {1,2,3,0}, '2': {...}, ... }
let selectedJur = null;   // null = todas

function resetEstratoTotals(){
  estratoTotalsGlobal = { '1':0,'2':0,'3':0,'0':0 };
  estratoTotalsByJur = {};
  jurisList.forEach(j=>{
    estratoTotalsByJur[String(j)] = { '1':0,'2':0,'3':0,'0':0 };
  });
}

function updateEstratoCards(sourceTotals){
  byId('estr1').textContent = sourceTotals['1'] || 0;
  byId('estr2').textContent = sourceTotals['2'] || 0;
  byId('estr3').textContent = sourceTotals['3'] || 0;
  byId('estr0').textContent = sourceTotals['0'] || 0;
}

function updateEstratoScopeLabel(){
  const lbl = byId('estratoScope');
  if(!lbl) return;
  if(selectedJur == null){
    lbl.textContent = 'Mostrando: todas las jurisdicciones';
  }else{
    lbl.textContent = `Mostrando: Juris ${selectedJur}`;
  }
}

function applyJurSelection(jur){ // jur = null | "all" | "1"..“11”
  const buttons = document.querySelectorAll('.btn-jur');
  buttons.forEach(b => b.classList.remove('active'));

  if(jur === 'all' || jur == null){
    selectedJur = null;
    updateEstratoCards(estratoTotalsGlobal);
    updateEstratoScopeLabel();
    const btnAll = document.querySelector('.btn-jur[data-jur="all"]');
    if(btnAll) btnAll.classList.add('active');
    return;
  }

  selectedJur = jur;
  const totals = estratoTotalsByJur[jur] || { '1':0,'2':0,'3':0,'0':0 };
  updateEstratoCards(totals);
  updateEstratoScopeLabel();

  const btn = document.querySelector(`.btn-jur[data-jur="${jur}"]`);
  if(btn) btn.classList.add('active');
}

// Delegación de eventos para los botones de jurisdicción
document.addEventListener('click', ev=>{
  const b = ev.target.closest && ev.target.closest('.btn-jur');
  if(!b) return;
  const val = b.getAttribute('data-jur');
  if(val === 'all') applyJurSelection('all');
  else applyJurSelection(String(val));
});

// ===== Carga de CSV =====
byId('fileInput').addEventListener('change',e=>{
  const file=e.target.files && e.target.files[0];
  if(!file) return;
  Papa.parse(file,{
    header:true,
    skipEmptyLines:true,
    transformHeader: h => (h||'').toLowerCase().trim(),
    complete: results => {
      const data = results.data || [];

      // Reiniciar capas y estado
      capaEstratos.clearLayers();
      capaPuntos.clearLayers();
      rowsData = [];
      resetEstratoTotals();
      let anyBounds=null;

      data.forEach((row,idx)=>{
        // Soporta 'juris' o 'js' o similares
        const jsRaw = (row.juris ?? row.js ?? row.jurisdiccion ?? row.jur ?? '');
        const jsNum = jsToNum(jsRaw); // 1..11 o null

        const w = (row.wktmap || row.wkt || row.geom || '').trim();
        if(!w) return;
        const g = parseWKT(w); if(!g) return;

        const col = colorEstrato(row.estrato);
        const eNum = parseEstratoNum(row.estrato);

        // Totales globales
        estratoTotalsGlobal[eNum] = (estratoTotalsGlobal[eNum] || 0) + 1;

        // Totales por juris
        if(jsNum != null){
          const key = String(jsNum);
          if(!estratoTotalsByJur[key]){
            estratoTotalsByJur[key] = { '1':0,'2':0,'3':0,'0':0 };
          }
          estratoTotalsByJur[key][eNum] = (estratoTotalsByJur[key][eNum] || 0) + 1;
        }

        if(g.type==='Point'){
          const m=L.circleMarker([g.lat,g.lon],{
              radius:6,color:'#000',weight:2,fillColor:col,fillOpacity:.9
            })
            .bindPopup(
              `<b>${esc(row.localidad||'-')}</b><br>` +
              `Municipio: ${esc(row.municipio||'-')}<br>` +
              `Juris: ${esc(jsNum != null ? jsNum : '-')}<br>` +
              `Estrato: ${esc(row.estrato||'-')}`
            )
            .addTo(capaPuntos);

          anyBounds = anyBounds
            ? anyBounds.extend(m.getLatLng())
            : L.latLngBounds(m.getLatLng(),m.getLatLng());

          rowsData.push({
            idx,
            localidad:row.localidad,
            municipio:row.municipio,
            jsNum,
            estrato:row.estrato,
            kind:'Point',
            center:[g.lat,g.lon],
            layer:m
          });

        }else if(g.type==='Polygon'){
          const feat={type:'Feature',geometry:{type:'Polygon',coordinates:[g.ringLonLat]}};
          const layer=L.geoJSON(feat,{
              style:{color:col,weight:1.5,fillColor:col,fillOpacity:.45}
            })
            .addTo(capaEstratos)
            .bindPopup(
              `<b>${esc(row.localidad||'-')}</b><br>` +
              `Municipio: ${esc(row.municipio||'-')}<br>` +
              `Juris: ${esc(jsNum != null ? jsNum : '-')}<br>` +
              `Estrato: ${esc(row.estrato||'-')}`
            );

          const b=layer.getBounds();
          anyBounds = anyBounds ? anyBounds.extend(b) : b;

          rowsData.push({
            idx,
            localidad:row.localidad,
            municipio:row.municipio,
            jsNum,
            estrato:row.estrato,
            kind:'Polygon',
            bounds:b,
            layer
          });
        }
      });

      // Totales globales al inicio
      updateEstratoCards(estratoTotalsGlobal);
      selectedJur = null;
      applyJurSelection('all'); // también actualiza label/switch

      // Totales de registros
      byId('lblCasos').textContent = data.length;
      byId('lblLocalidades').textContent = rowsData.length;

      // Listado
      filteredIdxs = rowsData.map((_,i)=>i);
      renderLista(filteredIdxs);

      if(anyBounds && anyBounds.isValid()) map.fitBounds(anyBounds.pad(0.2));
    }
  });
});

// ===== Listado + navegación =====
function renderLista(indices){
  const wrap=byId('listaLocalidades'); if(!wrap) return; wrap.innerHTML='';
  const max=Math.min(indices.length,200);
  for(let k=0;k<max;k++){
    const i=indices[k]; const r=rowsData[i];
    const div=document.createElement('div'); div.className='list-item';
    div.innerHTML=
      `<div><h4>${esc(r.localidad||'-')}</h4>`+
      `<p>Municipio: ${esc(r.municipio||'-')} · Juris: ${esc(r.jsNum != null ? r.jsNum : '-')} · ${r.kind}</p></div>`+
      `<div class='go'><button class='btn' data-idx='${i}'>Ir</button></div>`;
    wrap.appendChild(div);
  }
  byId('listaResumen').textContent=
    `${indices.length.toLocaleString('es-MX')} resultados`+
    `${indices.length>max?` (mostrando ${max})`:''}`;
}

function applyFilter(){
  const q=(byId('buscarLocalidad').value||'').toLowerCase().trim();
  if(!q){
    filteredIdxs=rowsData.map((_,i)=>i);
  }else{
    filteredIdxs=rowsData.map((r,i)=>({r,i}))
      .filter(({r})=>
        String(r.localidad||'').toLowerCase().includes(q) ||
        String(r.municipio||'').toLowerCase().includes(q)
      )
      .map(x=>x.i);
  }
  renderLista(filteredIdxs);
}

document.addEventListener('click',ev=>{
  const btn=ev.target.closest && ev.target.closest('button[data-idx]');
  if(!btn) return;
  const i=Number(btn.getAttribute('data-idx'));
  const r=rowsData[i]; if(!r) return;
  if(r.kind==='Point' && r.center){ map.setView(r.center,14); }
  else if(r.bounds){ map.fitBounds(r.bounds.pad(0.2)); }
  if(r.layer && typeof r.layer.openPopup==='function'){
    setTimeout(()=>{ try{ r.layer.openPopup(); }catch(e){} }, 200);
  }
});

// ===== Buscador de localidades (input + botón Limpiar) =====
window.addEventListener('DOMContentLoaded', () => {
  const buscarEl = byId('buscarLocalidad');
  const limpiarEl = byId('btnLimpiarFiltro');

  if (buscarEl) {
    buscarEl.addEventListener('input', applyFilter);
  }

  if (limpiarEl && buscarEl) {
    limpiarEl.addEventListener('click', (ev) => {
      ev.preventDefault();      // por si algún contenedor raro intenta enviar algo
      buscarEl.value = '';      // limpiar el cuadro de texto
      applyFilter();            // recargar la lista con TODAS las localidades
    });
  }
});


// ===== Exportar =====
async function exportPNG(){
  const node=byId('mapWrap');
  const blob=await domtoimage.toBlob(node,{bgcolor:'#000'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download='paluGIS_mapa.png'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function exportPDF(){
  const node=byId('mapWrap');
  const dataUrl=await domtoimage.toPng(node,{bgcolor:'#000'});
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({orientation:'landscape',unit:'pt',format:'a4'});
  const pageW=pdf.internal.pageSize.getWidth();
  const pageH=pdf.internal.pageSize.getHeight();
  const img=new Image(); img.src=dataUrl; await img.decode();
  const ratio=Math.min(pageW/img.width,pageH/img.height);
  const w=img.width*ratio, h=img.height*ratio;
  const x=(pageW-w)/2, y=(pageH-h)/2;
  pdf.addImage(dataUrl,'PNG',x,y,w,h); pdf.save('paluGIS_mapa.pdf');
}
byId('btnExportPNG').addEventListener('click',exportPNG);
byId('btnExportPDF').addEventListener('click',exportPDF);

// ===== Tests rápidos =====
(function(){
  let g = parseWKT('POINT(-96.92 19.54)');
  console.assert(g && g.type==='Point' && g.lon===-96.92 && g.lat===19.54,'Test POINT');
  g = parseWKT('POLYGON((0 0,0 1,1 1,1 0,0 0))');
  console.assert(g && g.type==='Polygon' && g.ringLonLat.length>=4,'Test POLYGON');
  g = parseWKT('MULTIPOLYGON(((0 0,0 1,1 1,1 0,0 0)))');
  console.assert(g && g.type==='Polygon','Test MULTIPOLYGON');
  console.assert(
    colorEstrato('estrato 1')==='#00ff00' &&
    colorEstrato('2')==='#ffff00' &&
    colorEstrato('3.0')==='#ff0000' &&
    colorEstrato('N/A')==='#808080',
    'Test colores estrato'
  );
})();

// ===== Gestión WKT: alta / baja / búsqueda =====
const PASSWORD_CORRECTA = "161125";

function validarPassword() {
  const pass = document.getElementById("password").value.trim();
  if (pass !== PASSWORD_CORRECTA) {
    alert("Contraseña incorrecta");
    return false;
  }
  return true;
}

function obtenerDatosFormulario() {
  const wktmap = document.getElementById("wktmap").value.trim();
  const js = document.getElementById("js").value.trim();
  const municipio = document.getElementById("municipio").value.trim();
  const localidad = document.getElementById("localidad").value.trim();

  if (!wktmap || !js || !municipio || !localidad) {
    alert("Completa todos los campos antes de continuar.");
    return null;
  }

  return { wktmap, js, municipio, localidad };
}

document.addEventListener("DOMContentLoaded", () => {
  const btnAgregar = document.getElementById("btnAgregarWkt");
  const btnEliminar = document.getElementById("btnEliminarWkt");
  const btnBuscar = document.getElementById("btnBuscarWkt");

  // AGREGAR WKT
  btnAgregar.addEventListener("click", async () => {
    if (!validarPassword()) return;

    const datos = obtenerDatosFormulario();
    if (!datos) return;

    try {
      // 🔴 CAMBIA esta URL por la de tu backend real
      const respuesta = await fetch("/api/localidades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos),
      });

      if (!respuesta.ok) {
        const texto = await respuesta.text();
        console.error(texto);
        throw new Error("Error al agregar en la base de datos");
      }

      alert("WKT agregado correctamente ✅");
    } catch (error) {
      console.error(error);
      alert("Ocurrió un error al agregar el WKT");
    }
  });

  // ELIMINAR WKT (solo usa wktmap + contraseña)
  btnEliminar.addEventListener("click", async () => {
    if (!validarPassword()) return;

    const wktmap = document.getElementById("wktmap").value.trim();
    if (!wktmap) {
      alert("Para eliminar, al menos pega el WKT del polígono.");
      return;
    }

    if (!confirm("¿Seguro que quieres eliminar este WKT?")) {
      return;
    }

    try {
      // 🔴 CAMBIA esta URL por la de tu backend real
      const respuesta = await fetch("/api/localidades", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wktmap }),
      });

      if (!respuesta.ok) {
        const texto = await respuesta.text();
        console.error(texto);
        throw new Error("Error al eliminar en la base de datos");
      }

      alert("WKT eliminado correctamente 🗑️");
    } catch (error) {
      console.error(error);
      alert("Ocurrió un error al eliminar el WKT");
    }
  });

  // BUSCAR WKT por juris + municipio + localidad
  btnBuscar.addEventListener("click", async () => {
    const js = document.getElementById("js").value.trim();
    const municipio = document.getElementById("municipio").value.trim();
    const localidad = document.getElementById("localidad").value.trim();

    if (!js && !municipio && !localidad) {
      alert("Ingresa al menos jurisdicción, municipio o localidad para buscar.");
      return;
    }

    try {
      // 🔴 Define este endpoint en tu backend.
      // Ejemplo esperado de respuesta: { wktmap: "POLYGON(...)" }
      const respuesta = await fetch("/api/localidades/buscar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ js, municipio, localidad }),
      });

      if (!respuesta.ok) {
        const texto = await respuesta.text();
        console.error(texto);
        throw new Error("Error al buscar en la base de datos");
      }

      const data = await respuesta.json();
      if (!data || !data.wktmap) {
        alert("No se encontró ningún WKT con esos datos.");
        return;
      }

      document.getElementById("wktmap").value = data.wktmap;
      alert("WKT encontrado y cargado en el área de texto ✅");
    } catch (error) {
      console.error(error);
      alert("Ocurrió un error al buscar el WKT");
    }
  });
});

