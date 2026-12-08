import { auth, db } from "./firebase-init.js";
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection, addDoc, deleteDoc, doc, getDocs,
  query, where, getCountFromServer, updateDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const loginSection = document.getElementById("login-section");
const adminSection = document.getElementById("admin-section");
const loginForm = document.getElementById("login-form");
const loginMsg = document.getElementById("login-msg");
const newForm = document.getElementById("new-event-form");
const newMsg = document.getElementById("new-event-msg");
const eventsList = document.getElementById("events-list");
const fieldsContainer = document.getElementById("dynamic-fields-container");

let editingEventId = null;
const eventsCol = collection(db, "events");
const regsCol = collection(db, "registrations");

// --- Login & Auth ---
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginMsg.innerHTML = "";
  const email = document.getElementById("login-email").value.trim();
  const pass = document.getElementById("login-password").value;
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    loginMsg.innerHTML = `<p class="msg error">Login fehlgeschlagen: ${err.code || err.message}</p>`;
  }
});

document.getElementById("logout-btn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  if (user) {
    loginSection.classList.add("hidden");
    adminSection.classList.remove("hidden");
    resetForm();
    loadEvents();
  } else {
    loginSection.classList.remove("hidden");
    adminSection.classList.add("hidden");
    eventsList.innerHTML = "";
    resetForm();
  }
});

// --- Tabs ---
document.getElementById("tab-new").addEventListener("click", () => {
  document.getElementById("tab-new").classList.add("active");
  document.getElementById("tab-list").classList.remove("active");
  document.getElementById("new-event-panel").classList.remove("hidden");
  document.getElementById("list-events-panel").classList.add("hidden");
});
document.getElementById("tab-list").addEventListener("click", () => {
  document.getElementById("tab-list").classList.add("active");
  document.getElementById("tab-new").classList.remove("active");
  document.getElementById("new-event-panel").classList.add("hidden");
  document.getElementById("list-events-panel").classList.remove("hidden");
  loadEvents();
});

// --- Dynamische Felder Logik ---
function addFieldRow(label = "", required = false, isTextarea = false) {
  const div = document.createElement("div");
  div.className = "dynamic-field-row";
  div.innerHTML = `
    <input type="text" placeholder="Feldbezeichnung (z.B. Name)" value="${escapeHtml(label)}" required>
    <label><input type="checkbox" ${required ? "checked" : ""}> Pflicht</label>
    <label><input type="checkbox" ${isTextarea ? "checked" : ""}> Mehrzeilig</label>
    <button type="button" class="remove-field" title="Feld entfernen">✕</button>
  `;
  div.querySelector(".remove-field").addEventListener("click", () => div.remove());
  fieldsContainer.appendChild(div);
}

document.getElementById("add-field-btn").addEventListener("click", () => addFieldRow());

// --- Formular zurücksetzen ---
function resetForm() {
  editingEventId = null;
  newForm.reset();
  document.getElementById("ev-max").value = "10";
  
  // Standardmäßig 2 Pflichtfelder anlegen
  fieldsContainer.innerHTML = "";
  addFieldRow("Name", true, false);
  addFieldRow("E-Mail", true, false);
  
  const submitBtn = newForm.querySelector('button[type="submit"]');
  submitBtn.textContent = "Termin anlegen";
  const cancelBtn = document.getElementById("cancel-edit-btn");
  if (cancelBtn) cancelBtn.remove();
  newMsg.innerHTML = "";
}

// --- Termin speichern oder aktualisieren ---
newForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  newMsg.innerHTML = "";
  
  // Dynamische Felder auslesen
  const fields = [];
  const fieldRows = fieldsContainer.querySelectorAll(".dynamic-field-row");
  let isValid = true;
  
  fieldRows.forEach(row => {
    const inputs = row.querySelectorAll("input");
    const label = inputs[0].value.trim();
    if (!label) { isValid = false; return; }
    const required = inputs[1].checked;
    const isTextarea = inputs[2].checked;
    fields.push({ label, required, isTextarea });
  });

  if (!isValid || fields.length === 0) {
    newMsg.innerHTML = '<p class="msg error">Bitte geben Sie allen Feldern einen Namen und legen Sie mindestens eines an.</p>';
    return;
  }
  const eventData = {
    name: document.getElementById("ev-name").value.trim(),
    date: document.getElementById("ev-date").value,
    time: document.getElementById("ev-time").value,
    location: document.getElementById("ev-location").value.trim(),
    description: document.getElementById("ev-desc").value.trim(),
    maxParticipants: parseInt(document.getElementById("ev-max").value, 10),
    fields: fields,
    allowGuests: document.getElementById("ev-allow-guests").checked // NEU
  };

  try {
    if (editingEventId) {
      await updateDoc(doc(db, "events", editingEventId), eventData);
      newMsg.innerHTML = '<p class="msg success">Termin wurde aktualisiert.</p>';
      resetForm();
      document.getElementById("tab-list").click();
    } else {
      eventData.createdAt = new Date().toISOString();
      await addDoc(eventsCol, eventData);
      newMsg.innerHTML = '<p class="msg success">Termin wurde gespeichert.</p>';
      resetForm();
    }
    loadEvents();
  } catch (err) {
    console.error(err);
    newMsg.innerHTML = `<p class="msg error">Fehler: ${err.message}</p>`;
  }
});

// --- Termine laden ---
async function loadEvents() {
  eventsList.innerHTML = '<p class="msg info">Lade…</p>';
  try {
    const snap = await getDocs(eventsCol);
    if (snap.empty) {
      eventsList.innerHTML = '<p class="msg info">Noch keine Termine angelegt.</p>';
      return;
    }
    
    // Punkt 3: Vergangene Termine im Admin auch anzeigen, aber markieren
    const events = [];
    const today = new Date().toISOString().split("T")[0];
    
    snap.forEach(d => {
      const ev = { id: d.id, ...d.data() };
      ev.isPast = ev.date < today;
      events.push(ev);
    });
    
    // Sortieren: Zukünftige nach oben, vergangene nach unten
    events.sort((a, b) => {
      if (a.isPast !== b.isPast) return a.isPast ? 1 : -1;
      return (a.date + a.time).localeCompare(b.date + b.time);
    });

    eventsList.innerHTML = "";
    for (const ev of events) {
      const cnt = await getCountFromServer(query(regsCol, where("eventId", "==", ev.id)));
      const count = cnt.data().count;

      const regSnap = await getDocs(query(regsCol, where("eventId", "==", ev.id)));
      const rawRegs = regSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      
      const regItems = rawRegs.map(r => {
        const answersList = Object.entries(r.answers || {}).map(([k, v]) => 
          `<br><small><em>${escapeHtml(k)}:</em> ${escapeHtml(v)}</small>`
        ).join("");
        return `<li style="display:flex; justify-content:space-between; align-items:center;">
          <div><strong>${escapeHtml(r.answers?.[ev.fields?.[0]?.label] || "Unbekannt")}</strong> ${answersList}</div>
          <button class="danger delete-reg-btn" data-regid="${r.id}" style="padding: 0.2rem 0.5rem; font-size: 0.75rem; margin: 0;">Austragen</button>
        </li>`;
      }).join("") || "<li><em>Keine Anmeldungen</em></li>";

      const div = document.createElement("div");
      div.className = "card";
      if (ev.isPast) div.style.opacity = "0.6";
      
      div.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <h3>${escapeHtml(ev.name)} ${ev.isPast ? '<span style="font-size:0.8rem; color:#dc2626;">(Vergangen)</span>' : ''}</h3>
        </div>
        <div class="event-meta">
          <span>📅 ${escapeHtml(ev.date)}</span>
          <span>🕒 ${escapeHtml(ev.time)} Uhr</span>
          <span>📍 ${escapeHtml(ev.location)}</span>
        </div>
        <p><strong>${count} / ${ev.maxParticipants}</strong> Anmeldungen</p>
        
        <details>
          <summary style="cursor:pointer; color:#1e3a8a; margin-bottom:0.5rem;">Anmeldeliste anzeigen</summary>
          <ul class="reg-list">${regItems}</ul>
          ${count > 0 ? `<button class="secondary export-btn" style="font-size:0.85rem; padding:0.4rem 0.8rem; margin-top:0.5rem;">Als CSV exportieren</button>` : ""}
        </details>
        
        <div style="margin-top: 1rem; border-top: 1px solid #e5e7eb; padding-top: 1rem;">
          <button class="edit-btn" style="background:#6b7280;">Bearbeiten</button>
          <button class="danger delete-btn">Termin löschen</button>
        </div>
      `;

      // Austragen Button
      div.querySelectorAll(".delete-reg-btn").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          if (!confirm("Diese Anmeldung wirklich austragen?")) return;
          try {
            await deleteDoc(doc(db, "registrations", e.target.dataset.regid));
            loadEvents(); // Liste neu laden
          } catch (err) { alert("Fehler: " + err.message); }
        });
      });

      // Bearbeiten Button
      div.querySelector(".edit-btn").addEventListener("click", () => {
        editingEventId = ev.id;
        document.getElementById("ev-name").value = ev.name || "";
        document.getElementById("ev-date").value = ev.date || "";
        document.getElementById("ev-time").value = ev.time || "";
        document.getElementById("ev-location").value = ev.location || "";
        document.getElementById("ev-desc").value = ev.description || "";
        document.getElementById("ev-max").value = ev.maxParticipants || 10;
        document.getElementById("ev-allow-guests").checked = ev.allowGuests || false;
        
        fieldsContainer.innerHTML = "";
        if (ev.fields && ev.fields.length > 0) {
          ev.fields.forEach(f => addFieldRow(f.label, f.required, f.isTextarea));
        } else {
          addFieldRow("Name", true, false); // Fallback für alte Termine
        }

        const submitBtn = newForm.querySelector('button[type="submit"]');
        submitBtn.textContent = "Änderungen speichern";
        if (!document.getElementById("cancel-edit-btn")) {
          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button"; cancelBtn.id = "cancel-edit-btn";
          cancelBtn.className = "secondary"; cancelBtn.style.marginLeft = "0.5rem";
          cancelBtn.textContent = "Abbrechen";
          cancelBtn.addEventListener("click", resetForm);
          submitBtn.parentNode.insertBefore(cancelBtn, submitBtn.nextSibling);
        }
        document.getElementById("tab-new").click();
      });

      // Termin löschen
      div.querySelector(".delete-btn").addEventListener("click", async () => {
        if (!confirm(`Termin "${ev.name}" wirklich löschen? (Die Anmeldungen bleiben in der DB)`)) return;
        try {
          await deleteDoc(doc(db, "events", ev.id));
          if (editingEventId === ev.id) resetForm();
          loadEvents();
        } catch (err) { alert("Fehler: " + err.message); }
      });

      // CSV Export (dynamisch angepasst)
      const exportBtn = div.querySelector(".export-btn");
      if (exportBtn) {
        exportBtn.addEventListener("click", () => exportToCsv(ev.name, ev.fields || [], rawRegs));
      }

      eventsList.appendChild(div);
    }
  } catch (err) {
    console.error(err);
    eventsList.innerHTML = `<p class="msg error">Fehler: ${err.message}</p>`;
  }
}

// --- CSV Export dynamisch ---
function exportToCsv(eventName, fields, regs) {
  const headers = [...fields.map(f => `"${f.label.replace(/"/g, '""')}"`), '"Anmeldedatum"', '"Begleitperson"'];
  
  const rows = [];
  
  regs.forEach(r => {
    const seats = r.seats || 1;
    const dateStr = r.createdAt ? new Date(r.createdAt).toLocaleString("de-DE") : "";
    
    // Basisdaten der Buchung
    const baseData = fields.map(f => {
      const val = r.answers?.[f.label] || "";
      return `"${String(val).replace(/"/g, '""')}"`;
    });
    
    // Erzeuge für jeden gebuchten Platz eine eigene Zeile
    for (let i = 1; i <= seats; i++) {
      // Bei der zweiten Person (i > 1) hängen wir "(Begleitperson X)" an den Namen an, falls es ein Namensfeld gibt
      let rowData = [...baseData];
      if (i > 1 && fields.length > 0 && fields[0].label.toLowerCase().includes("name")) {
        // Wenn das erste Feld ein Namensfeld ist, modifizieren wir es für die Begleitpersonen
        rowData[0] = `"${String(r.answers?.[fields[0].label] || "").replace(/"/g, '""')} (Begleitperson ${i-1})"`;
      }
      
      const mainPerson = i === 1 ? "Ja" : "Nein";
      rowData.push(`"${dateStr}"`);
      rowData.push(`"${mainPerson}"`);
      
      rows.push(rowData.join(";"));
    }
  });

  const csvContent = [headers.join(";"), ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = eventName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  a.download = `anmeldungen_${safeName}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

  const csvContent = [headers.join(";"), ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = eventName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  a.download = `anmeldungen_${safeName}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
