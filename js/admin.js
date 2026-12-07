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

// Zustand für Bearbeitung
let editingEventId = null;

const eventsCol = collection(db, "events");
const regsCol = collection(db, "registrations");

// Login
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
    resetForm(); // Formular zurücksetzen
    loadEvents();
  } else {
    loginSection.classList.remove("hidden");
    adminSection.classList.add("hidden");
    eventsList.innerHTML = "";
    resetForm();
  }
});

// Tabs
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

// Formular zurücksetzen (für Neuanlage oder Abbruch der Bearbeitung)
function resetForm() {
  editingEventId = null;
  newForm.reset();
  document.getElementById("ev-f0").value = "Name";
  document.getElementById("ev-f1").value = "E-Mail";
  document.getElementById("ev-f2").value = "Bemerkung";
  document.getElementById("ev-max").value = "10";
  
  const submitBtn = newForm.querySelector('button[type="submit"]');
  submitBtn.textContent = "Termin anlegen";
  
  // Abbrechen-Button entfernen, falls vorhanden
  const cancelBtn = document.getElementById("cancel-edit-btn");
  if (cancelBtn) cancelBtn.remove();
  newMsg.innerHTML = "";
}

// Neuen Termin speichern ODER bestehenden aktualisieren
newForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  newMsg.innerHTML = "";
  
  const eventData = {
    name: document.getElementById("ev-name").value.trim(),
    date: document.getElementById("ev-date").value,
    time: document.getElementById("ev-time").value,
    location: document.getElementById("ev-location").value.trim(),
    description: document.getElementById("ev-desc").value.trim(),
    maxParticipants: parseInt(document.getElementById("ev-max").value, 10),
    fieldLabels: [
      document.getElementById("ev-f0").value.trim() || "Name",
      document.getElementById("ev-f1").value.trim() || "E-Mail",
      document.getElementById("ev-f2").value.trim() || "Bemerkung"
    ]
  };

  try {
    if (editingEventId) {
      // Update
      await updateDoc(doc(db, "events", editingEventId), eventData);
      newMsg.innerHTML = '<p class="msg success">Termin wurde aktualisiert.</p>';
      resetForm();
      // Wechsle zurück zur Liste
      document.getElementById("tab-list").click();
    } else {
      // Neu anlegen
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

// Termine + Anmeldungen laden
async function loadEvents() {
  eventsList.innerHTML = '<p class="msg info">Lade…</p>';
  try {
    const snap = await getDocs(eventsCol);
    if (snap.empty) {
      eventsList.innerHTML = '<p class="msg info">Noch keine Termine angelegt.</p>';
      return;
    }
    const events = [];
    snap.forEach(d => events.push({ id: d.id, ...d.data() }));
    events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    eventsList.innerHTML = "";
    for (const ev of events) {
      const cnt = await getCountFromServer(
        query(regsCol, where("eventId", "==", ev.id))
      );
      const count = cnt.data().count;

      const regSnap = await getDocs(
        query(regsCol, where("eventId", "==", ev.id))
      );
      const rawRegs = regSnap.docs.map(d => d.data());
      
      const regItems = rawRegs.map(r => {
        return `<li>
          <strong>${escapeHtml(r.field0)}</strong> – ${escapeHtml(r.field1)}
          ${r.field2 ? `<br><small>${escapeHtml(r.field2)}</small>` : ""}
        </li>`;
      }).join("") || "<li><em>Keine Anmeldungen</em></li>";

      const div = document.createElement("div");
      div.className = "card";
      div.innerHTML = `
        <h3>${escapeHtml(ev.name)}</h3>
        <div class="event-meta">
          <span>📅 ${escapeHtml(ev.date)}</span>
          <span>🕒 ${escapeHtml(ev.time)} Uhr</span>
          <span>📍 ${escapeHtml(ev.location)}</span>
        </div>
        <p>${escapeHtml(ev.description || "")}</p>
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

      // Event Listener für Bearbeiten
      div.querySelector(".edit-btn").addEventListener("click", () => {
        editingEventId = ev.id;
        // Formular füllen
        document.getElementById("ev-name").value = ev.name || "";
        document.getElementById("ev-date").value = ev.date || "";
        document.getElementById("ev-time").value = ev.time || "";
        document.getElementById("ev-location").value = ev.location || "";
        document.getElementById("ev-desc").value = ev.description || "";
        document.getElementById("ev-max").value = ev.maxParticipants || 10;
        document.getElementById("ev-f0").value = ev.fieldLabels?.[0] || "Name";
        document.getElementById("ev-f1").value = ev.fieldLabels?.[1] || "E-Mail";
        document.getElementById("ev-f2").value = ev.fieldLabels?.[2] || "Bemerkung";

        // Button-Text ändern
        const submitBtn = newForm.querySelector('button[type="submit"]');
        submitBtn.textContent = "Änderungen speichern";

        // Abbrechen-Button hinzufügen, falls noch nicht da
        if (!document.getElementById("cancel-edit-btn")) {
          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.id = "cancel-edit-btn";
          cancelBtn.className = "secondary";
          cancelBtn.style.marginLeft = "0.5rem";
          cancelBtn.textContent = "Abbrechen";
          cancelBtn.addEventListener("click", resetForm);
          submitBtn.parentNode.insertBefore(cancelBtn, submitBtn.nextSibling);
        }

        // Zum Formular wechseln
        document.getElementById("tab-new").click();
      });

      // Event Listener für Löschen
      div.querySelector(".delete-btn").addEventListener("click", async () => {
        if (!confirm(`Termin "${ev.name}" wirklich löschen?`)) return;
        try {
          await deleteDoc(doc(db, "events", ev.id));
          if (editingEventId === ev.id) resetForm(); // Falls der bearbeitete Termin gelöscht wird
          loadEvents();
        } catch (err) {
          alert("Löschen fehlgeschlagen: " + err.message);
        }
      });

      // Event Listener für CSV Export
      const exportBtn = div.querySelector(".export-btn");
      if (exportBtn) {
        exportBtn.addEventListener("click", () => {
          exportToCsv(ev.name, ev.fieldLabels || ["Feld 1", "Feld 2", "Feld 3"], rawRegs);
        });
      }

      eventsList.appendChild(div);
    }
  } catch (err) {
    console.error(err);
    eventsList.innerHTML = `<p class="msg error">Fehler: ${err.message}</p>`;
  }
}

// Hilfsfunktion für CSV Export
function exportToCsv(eventName, labels, regs) {
  // CSV-Kopfzeile zusammenbauen
  const headers = [labels[0], labels[1], labels[2] || "Optional", "Anmeldedatum"];
  
  // Zeilen für die Daten
  const rows = regs.map(r => {
    // Werte bereinigen (Anführungszeichen verdoppeln, falls Kommas vorkommen)
    const clean = (val) => `"${String(val || "").replace(/"/g, '""')}"`;
    const dateStr = r.createdAt ? new Date(r.createdAt).toLocaleString("de-DE") : "";
    return [clean(r.field0), clean(r.field1), clean(r.field2), clean(dateStr)].join(";");
  });

  // Zusammenfügen (Semikolon als Trennzeichen ist in DE-Excel Standard)
  const csvContent = [headers.join(";"), ...rows].join("\n");
  
  // BOM (Byte Order Mark) hinzufügen, damit Excel Umlaute (ä, ö, ü) richtig erkennt
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  
  // Download-Link erstellen und klicken
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  // Dateinamen bereinigen (keine Sonderzeichen)
  const safeName = eventName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  a.download = `anmeldungen_${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
