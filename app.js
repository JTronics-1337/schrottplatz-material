"use strict";
// Schrottplatz – Materialbilanz
// Buchungen liegen zentral in Supabase (Tabelle "buchungen"), Login über Supabase Auth.

// Materialliste: kommt aus der Tabelle "materialien" in Supabase.
// materialien.js dient nur als Ersatz, falls die Tabelle (noch) nicht erreichbar ist.
// Sortierung: Nummern links mit Nullen aufgefüllt, dann Zeichen für Zeichen (3969 < 396C < 3970 < 5001)
const sortKey = nr => nr.toUpperCase().padStart(12, "0");
const sortNr = (a, b) => sortKey(a.nr) < sortKey(b.nr) ? -1 : sortKey(a.nr) > sortKey(b.nr) ? 1 : 0;
let ALLE = [], MAT = [];
function setMaterial(liste){
  ALLE = liste.map(m => ({nr:String(m.nr).trim(), name:m.name||"", start:Number(m.start)||0, aktiv:m.aktiv !== false})).sort(sortNr);
  MAT = ALLE.filter(m => m.aktiv);
}
setMaterial(window.MATERIALIEN || []);
let materialAusDb = false;
const EMAIL_DOMAIN = "@schrottplatz.local";      // Benutzername "xyz" → xyz@schrottplatz.local
const QUEUE_KEY = "schrottplatz-material-warteschlange";
const $ = id => document.getElementById(id);

let sb = null, user = null, buchungen = [], kanal = null;

// ---------- Hilfsfunktionen ----------
const fmt = n => Number(n).toLocaleString("de-AT", {maximumFractionDigits:0});
const zeit = ts => new Date(ts).toLocaleString("de-AT", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let letzterFehler = "";
function status(text, cls, fehler){ const el = $("status"); el.textContent = text; el.className = "status " + (cls||""); letzterFehler = fehler || ""; }
$("status").onclick = () => { if(letzterFehler) alert("Verbindungsproblem:\n" + letzterFehler); };

// Buchungen, die (z. B. ohne Netz) noch nicht hochgeladen sind
function queueLesen(){ try{ return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; }catch(e){ return []; } }
function queueSchreiben(q){ try{ localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); }catch(e){} }

// ---------- Start ----------
if(!window.SUPABASE_URL || !window.SUPABASE_KEY || !window.supabase){
  $("loginFehler").textContent = "Die App ist noch nicht mit der Datenbank verbunden (config.js).";
} else {
  sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY, {
    auth:{ persistSession:true, autoRefreshToken:true, storageKey:"schrottplatz-material-auth" }
  });
  sb.auth.getSession().then(({data}) => { if(data.session) angemeldet(data.session.user); });
  sb.auth.onAuthStateChange((ev, session) => {
    if(ev === "SIGNED_OUT"){ location.reload(); }
  });
}

$("loginForm").onsubmit = async e => {
  e.preventDefault();
  if(!sb) return;
  let u = $("lUser").value.trim().toLowerCase();
  const email = u.includes("@") ? u : u + EMAIL_DOMAIN;
  $("loginFehler").textContent = "Anmelden …";
  const {data, error} = await sb.auth.signInWithPassword({email, password:$("lPass").value});
  if(error){
    $("loginFehler").textContent = /fetch|network/i.test(error.message)
      ? "Keine Verbindung zum Server. Internet / Firmennetz prüfen."
      : "Benutzername oder Passwort falsch.";
    return;
  }
  $("lPass").value = "";
  angemeldet(data.user);
};

async function angemeldet(u){
  user = u;
  document.body.classList.remove("gesperrt");
  $("login").style.display = "none";
  $("infoUser").textContent = "Angemeldet als " + (u.email || "").replace(EMAIL_DOMAIN, "");
  await warteschlangeSenden();
  await laden();
  live();
}

// ---------- Daten laden / Live-Abgleich ----------
async function materialLaden(){
  const {data, error} = await sb.from("materialien").select("nr,name,aktiv").limit(5000);
  if(!error && data && data.length){ setMaterial(data); materialAusDb = true; }
}
async function laden(){
  status("lädt …");
  await materialLaden();
  const alle = []; const seite = 1000;
  for(let von = 0; ; von += seite){
    const {data, error} = await sb.from("buchungen").select("id,ts,nr,typ,kg").order("id", {ascending:true}).range(von, von + seite - 1);
    if(error){ console.error(error); status("offline – antippen", "warn", (error.code ? error.code + ": " : "") + error.message); render(); return; }
    alle.push(...data);
    if(data.length < seite) break;
  }
  buchungen = alle;
  statusAktualisieren();
  render();
}
function statusAktualisieren(){
  const q = queueLesen().length;
  if(q) status(`${q} nicht gesendet`, "warn"); else status("● verbunden", "ok");
}
function live(){
  if(kanal) sb.removeChannel(kanal);
  kanal = sb.channel("buchungen-live")
    .on("postgres_changes", {event:"*", schema:"public", table:"buchungen"}, () => laden())
    .on("postgres_changes", {event:"*", schema:"public", table:"materialien"}, () => laden())
    .subscribe();
}
// beim Zurückkehren zur Seite / wenn Netz wieder da: neu laden
document.addEventListener("visibilitychange", () => { if(!document.hidden && user){ warteschlangeSenden().then(laden); } });
window.addEventListener("online", () => { if(user){ warteschlangeSenden().then(laden); } });
setInterval(() => { if(user && queueLesen().length) warteschlangeSenden().then(laden); }, 30000);

async function warteschlangeSenden(){
  const q = queueLesen(); if(!q.length) return;
  const rest = [];
  for(const b of q){
    const {error} = await sb.from("buchungen").insert(b);
    if(error) rest.push(b);
  }
  queueSchreiben(rest);
}

// ---------- Rechnen ----------
// typ: "+" zubuchen, "-" abbuchen, "inv" Inventur (setzt Bestand)
function alleBuchungen(){ return buchungen.concat(queueLesen().map(b => ({...b, offen:true}))); }
function bestand(nr, bisIndex){
  const liste = alleBuchungen();
  const m = ALLE.find(x => x.nr === nr); let b = m ? m.start : 0;
  const ende = bisIndex === undefined ? liste.length : bisIndex + 1;
  for(let i = 0; i < ende; i++){
    const x = liste[i]; if(x.nr !== nr) continue;
    if(x.typ === "inv") b = x.kg; else if(x.typ === "+") b += x.kg; else b -= x.kg;
  }
  return b;
}

async function speichernBuchung(b){
  const neu = {...b, ts:new Date().toISOString(), geraet: innerWidth >= 900 ? "Monitor" : "Handy"};
  const {error} = await sb.from("buchungen").insert(neu);
  if(error){
    // Netz weg o. Ä.: lokal merken und später automatisch nachsenden
    const q = queueLesen(); q.push(neu); queueSchreiben(q);
  }
  await laden();
}

// ---------- Ansichten ----------
document.querySelectorAll("nav button").forEach(b => b.onclick = () => {
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === b.dataset.v));
  render();
});

let gewaehlt = null, eingabe = "";

function renderTiles(){
  const q = $("suche").value.trim().toLowerCase();
  $("tiles").innerHTML = MAT
    .filter(m => !q || m.nr.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
    .map(m => { const b = bestand(m.nr);
      return `<button class="tile${m.nr===gewaehlt?" sel":""}" data-nr="${esc(m.nr)}">
        <div><div class="nr">${esc(m.nr)}</div><div class="name">${esc(m.name)||"&nbsp;"}</div></div>
        <div class="kg${b<0?" neg":""}">${fmt(b)} kg</div></button>`; }).join("")
    || `<div class="hint">Keine Materialnummer gefunden.</div>`;
}
$("tiles").onclick = e => {
  const t = e.target.closest(".tile"); if(!t) return;
  gewaehlt = t.dataset.nr; eingabe = "";
  $("panel").classList.add("open");
  render();
};
$("suche").oninput = renderTiles;
$("schliessen").onclick = () => $("panel").classList.remove("open");

function renderPanel(){
  const m = MAT.find(x => x.nr === gewaehlt);
  const kg = Number(eingabe) || 0;
  $("selinfo").innerHTML = m
    ? `<div class="nr">${esc(m.nr)}</div><div class="name">${esc(m.name)}</div>
       <div class="bestand">Bestand: <b>${fmt(bestand(m.nr))} kg</b></div>`
    : `<div class="hint">Material antippen, dann kg vom Kran eingeben.</div>`;
  $("anzeige").innerHTML = `${fmt(kg)}<small>kg</small>`;
  const ok = !!m && kg > 0 && !beschaeftigt;
  $("plus").disabled = !ok;
  $("minus").disabled = !ok;
  $("vorschau").textContent = m && kg > 0
    ? `Bei +: ${fmt(bestand(m.nr)+kg)} kg  ·  bei −: ${fmt(bestand(m.nr)-kg)} kg` : "";
}
$("keypad").onclick = e => {
  const b = e.target.closest("button"); if(!b) return;
  if(b.dataset.k === "C") eingabe = "";
  else if(b.dataset.k === "B") eingabe = eingabe.slice(0,-1);
  else if(eingabe.length < 6) eingabe = (eingabe + b.textContent).replace(/^0+/, "");
  renderPanel();
};
let beschaeftigt = false;
async function buchen(typ){
  const kg = Number(eingabe) || 0; if(!gewaehlt || kg <= 0 || beschaeftigt) return;
  const nr = gewaehlt;
  const neu = bestand(nr) + (typ === "+" ? kg : -kg);
  if(neu < 0 && !confirm(`Achtung: Bestand von ${nr} wird negativ (${fmt(neu)} kg). Trotzdem buchen?`)) return;
  beschaeftigt = true; renderPanel();
  await speichernBuchung({nr, typ, kg});
  beschaeftigt = false; eingabe = "";
  toast(`${nr}: ${typ} ${fmt(kg)} kg → ${fmt(neu)} kg`);
  $("panel").classList.remove("open");
  render();
}
$("plus").onclick = () => buchen("+");
$("minus").onclick = () => buchen("-");

// ---------- Rückgängig ----------
let toastTimer;
function toast(text, rueckgaengig = true){
  $("toastText").textContent = text;
  $("toastUndo").style.display = rueckgaengig ? "" : "none";
  const t = $("toast"); t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 8000);
}
async function undo(){
  $("toast").classList.remove("show");
  const q = queueLesen();
  if(q.length){ q.pop(); queueSchreiben(q); render(); statusAktualisieren(); return; }
  const x = buchungen[buchungen.length-1]; if(!x) return;
  const {error} = await sb.from("buchungen").delete().eq("id", x.id);
  if(error){ alert("Rückgängig nicht möglich – keine Verbindung zum Server."); return; }
  await laden();
}
$("toastUndo").onclick = undo;
$("undoLast").onclick = () => {
  const liste = alleBuchungen(); const x = liste[liste.length-1];
  if(!x){ alert("Keine Buchungen vorhanden."); return; }
  if(confirm(`Letzte Buchung löschen?\n${zeit(x.ts)} – ${x.nr}: ${x.typ==="inv"?"Inventur":x.typ} ${fmt(x.kg)} kg`)) undo();
};

// ---------- Verlauf & Übersicht ----------
function renderLog(){
  const liste = alleBuchungen(); const rows = [];
  for(let i = liste.length-1; i >= 0 && rows.length < 300; i--){
    const x = liste[i];
    const cls = x.typ === "+" ? "p" : x.typ === "-" ? "m" : "i";
    const txt = x.typ === "inv" ? `Inventur ${fmt(x.kg)}` : `${x.typ} ${fmt(x.kg)}`;
    rows.push(`<tr><td>${zeit(x.ts)}${x.offen?" ⏳":""}</td><td>${esc(x.nr)}</td><td class="num ${cls}">${txt}</td><td class="num">${fmt(bestand(x.nr,i))}</td></tr>`);
  }
  $("logBody").innerHTML = rows.join("") || `<tr><td colspan="4" class="hint">Noch keine Buchungen.</td></tr>`;
}
function renderSum(){
  $("sumBody").innerHTML = MAT.map(m =>
    `<tr><td>${esc(m.nr)}</td><td>${esc(m.name)}</td><td class="num">${fmt(m.start)}</td><td class="num">${fmt(bestand(m.nr))}</td></tr>`).join("");
  const sel = $("invMat"), alt = sel.value;
  sel.innerHTML = MAT.map(m => `<option value="${esc(m.nr)}">${esc(m.nr)}${m.name?" – "+esc(m.name):""}</option>`).join("");
  if(alt) sel.value = alt;
}

// ---------- Export (Excel-taugliche CSV) ----------
function csv(name, zeilen){
  const text = "\ufeff" + zeilen.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], {type:"text/csv;charset=utf-8"}));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const heute = () => new Date().toISOString().slice(0,10);
$("expLog").onclick = () => { const liste = alleBuchungen(); csv(`Verlauf_${heute()}.csv`,
  [["Datum","Uhrzeit","Materialnummer","Bezeichnung","Art","kg","Bestand danach kg"]].concat(
  liste.map((x,i) => { const d = new Date(x.ts), m = ALLE.find(y => y.nr === x.nr);
    return [d.toLocaleDateString("de-AT"), d.toLocaleTimeString("de-AT"), x.nr, m?m.name:"",
      x.typ==="+"?"Zubuchen":x.typ==="-"?"Abbuchen":"Inventur", x.kg, bestand(x.nr,i)]; }))); };
$("expSum").onclick = () => csv(`Bestand_${heute()}.csv`,
  [["Materialnummer","Bezeichnung","Startgewicht kg","Bestand kg"]].concat(
  MAT.map(m => [m.nr, m.name, m.start, bestand(m.nr)])));

// ---------- Inventur, Reset, Abmelden ----------
$("invSet").onclick = async () => {
  const nr = $("invMat").value, roh = $("invKg").value, kg = Number(roh);
  if(!nr || roh === "" || !(kg >= 0)){ alert("Bitte Material und kg eingeben."); return; }
  if(!confirm(`Bestand von ${nr} auf ${fmt(kg)} kg setzen?`)) return;
  await speichernBuchung({nr, typ:"inv", kg: Math.round(kg)});
  $("invKg").value = ""; toast(`${nr}: Inventur → ${fmt(kg)} kg`); render();
};
$("reset").onclick = async () => {
  if(!confirm("Wirklich ALLE Buchungen löschen – auf allen Geräten?")) return;
  if(prompt('Zum Bestätigen bitte LÖSCHEN eintippen:') !== "LÖSCHEN") return;
  const {error} = await sb.from("buchungen").delete().gt("id", 0);
  if(error){ alert("Löschen nicht möglich: " + error.message); return; }
  queueSchreiben([]); await laden();
};
$("abmelden").onclick = async () => {
  if(queueLesen().length && !confirm("Es gibt noch nicht gesendete Buchungen. Trotzdem abmelden?")) return;
  await sb.auth.signOut();
};

// ---------- Nummern verwalten ----------
function renderNummern(){
  $("nrHinweis").textContent = materialAusDb ? "" : "Hinweis: Nummernverwaltung ist erst nach dem Einrichten der Tabelle „materialien“ in Supabase aktiv.";
  $("nrListe").innerHTML = ALLE.map(m => `<tr${m.aktiv?"":' class="aus"'}>
      <td>${esc(m.nr)}</td><td>${esc(m.name)}</td><td class="num">${fmt(bestand(m.nr))}</td>
      <td class="num nowrap"><button class="btn klein" data-name="${esc(m.nr)}">Bezeichnung</button>
        <button class="btn klein" data-nr="${esc(m.nr)}" data-aktiv="${m.aktiv?0:1}">${m.aktiv?"Ausblenden":"Einblenden"}</button></td></tr>`).join("");
}
$("nrAdd").onclick = async () => {
  const nr = $("nrNeu").value.trim().toUpperCase(), name = $("nrName").value.trim();
  if(!nr){ alert("Bitte eine Nummer eingeben."); return; }
  if(!/^[0-9A-Z][0-9A-Z.\-\/]{0,19}$/.test(nr)){ alert("Nummer darf nur Ziffern, Buchstaben, Punkt, Bindestrich oder / enthalten."); return; }
  const da = ALLE.find(m => m.nr.toUpperCase() === nr);
  if(da && da.aktiv){ alert(`Nummer ${da.nr} gibt es schon.`); return; }
  if(!materialAusDb){ alert("Die Tabelle „materialien“ ist in Supabase noch nicht eingerichtet."); return; }
  const {error} = da
    ? await sb.from("materialien").update({aktiv:true, name: name || da.name}).eq("nr", da.nr)
    : await sb.from("materialien").insert({nr, name});
  if(error){ alert("Hinzufügen nicht möglich: " + error.message); return; }
  $("nrNeu").value = ""; $("nrName").value = "";
  toast(da ? `${da.nr} wieder eingeblendet` : `Nummer ${nr} hinzugefügt`, false);
  await laden();
};
$("nrListe").onclick = async e => {
  const bn = e.target.closest("button[data-name]");
  if(bn){
    const nr = bn.dataset.name, m = ALLE.find(x => x.nr === nr);
    if(!materialAusDb){ alert("Die Tabelle „materialien“ ist in Supabase noch nicht eingerichtet."); return; }
    const neu = prompt(`Bezeichnung für ${nr}:\n(leer lassen = keine Bezeichnung)`, m ? m.name : "");
    if(neu === null) return;                       // Abbrechen
    const {error} = await sb.from("materialien").update({name: neu.trim()}).eq("nr", nr);
    if(error){ alert("Ändern nicht möglich: " + error.message); return; }
    toast(`${nr}: Bezeichnung gespeichert`, false);
    await laden(); return;
  }
  const b = e.target.closest("button[data-nr]"); if(!b) return;
  const nr = b.dataset.nr, aktiv = b.dataset.aktiv === "1";
  if(!aktiv && !confirm(`Nummer ${nr} ausblenden?\nDie Buchungen bleiben erhalten, die Kachel verschwindet nur.`)) return;
  const {error} = await sb.from("materialien").update({aktiv}).eq("nr", nr);
  if(error){ alert("Ändern nicht möglich: " + error.message); return; }
  await laden();
};

function render(){ renderTiles(); renderPanel(); renderLog(); renderSum(); renderNummern(); }
render();
