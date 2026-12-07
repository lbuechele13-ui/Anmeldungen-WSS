import { auth, db } from "./firebase-init.js";
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection, addDoc, deleteDoc, doc, getDocs,
  query, where, getCountFromServer
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const loginSection = document.getElementById("login-section");
const adminSection = document.getElementById("admin-section");
const loginForm = document.getElementById("login-form");
const loginMsg = document.getElementById("login-msg");
const newForm = document.getElementById("new-event-form");
const newMsg = document.getElementById("new-event-msg");
const eventsList = document.getElementById("events-list");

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
    loadEvents();
  } else {
    loginSection.classList.remove("hidden");
    adminSection.classList.add("hidden");
    eventsList.innerHTML = "";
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

// Neuen Termin speichern
newForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  newMsg.innerHTML = "";
  try {
    await addDoc(eventsCol, {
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
      ],
      createdAt: new Date().toISOString()
    });
    newForm.reset();
    document.getElementById("ev-f0").value = "Name";
    document.getElementById("ev-f1").value = "E-Mail";
    document.getElementById("ev-f2").value = "Bemerkung";
    newMsg.innerHTML = '<p class="msg success">Termin wurde gespeichert.</p>';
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
      const regItems = regSnap.docs.map(d => {
        const r = d.data();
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
        <details><summary>Anmeldeliste anzeigen</summary>
          <ul class="reg-list">${regItems}</ul>
        </details>
        <button class="danger" data-id="${ev.id}">Termin löschen</button>
      `;
      div.querySelector("button.danger").addEventListener("click", async () => {
        if (!confirm(`Termin "${ev.name}" wirklich löschen?`)) return;
        try {
          await deleteDoc(doc(db, "events", ev.id));
          loadEvents();
        } catch (err) {
          alert("Löschen fehlgeschlagen: " + err.message);
        }
      });
      eventsList.appendChild(div);
    }
  } catch (err) {
    console.error(err);
    eventsList.innerHTML = `<p class="msg error">Fehler: ${err.message}</p>`;
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
