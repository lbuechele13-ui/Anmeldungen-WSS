import { db } from "./firebase-init.js";
import {
  collection, getDocs, addDoc, query, where,
  getCountFromServer
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const container = document.getElementById("events-container");
const eventsCol = collection(db, "events");
const regsCol = collection(db, "registrations");

const STORAGE_KEY = "my_registrations";
function hasRegistered(eventId) {
  const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  return list.includes(eventId);
}
function markRegistered(eventId) {
  const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  list.push(eventId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

async function loadEvents() {
  try {
    const snap = await getDocs(eventsCol);
    if (snap.empty) {
      container.innerHTML = '<p class="msg info">Aktuell sind keine Termine verfügbar.</p>';
      return;
    }
    container.innerHTML = "";
    const events = [];
    const today = new Date().toISOString().split("T")[0]; // Format YYYY-MM-DD

    snap.forEach(d => {
      const ev = { id: d.id, ...d.data() };
      // Punkt 3: Nur zukünftige oder heutige Termine anzeigen
      if (ev.date >= today) {
        events.push(ev);
      }
    });
    
    if (events.length === 0) {
      container.innerHTML = '<p class="msg info">Aktuell sind keine (zukünftigen) Termine verfügbar.</p>';
      return;
    }

    events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    for (const ev of events) {
      container.appendChild(await renderEvent(ev));
    }
  } catch (err) {
    console.error(err);
    container.innerHTML = `<p class="msg error">Fehler beim Laden: ${escapeHtml(err.message)}</p>`;
  }
}

async function renderEvent(ev) {
  const card = document.createElement("div");
  card.className = "card event-card";

  const dateStr = new Date(ev.date + "T00:00:00").toLocaleDateString("de-DE", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric"
  });

    let count = 0;
  try {
    // Wir holen uns alle Anmeldungen, um die Plätze zusammenzurechnen
    const regSnap = await getDocs(query(regsCol, where("eventId", "==", ev.id)));
    regSnap.forEach(d => {
      // Falls "seats" (Plätze) existiert, nehmen wir das, sonst 1
      count += (d.data().seats || 1);
    });
  } catch (e) { console.warn("Count-Fehler:", e); }

  const soldOut = count >= ev.maxParticipants;

  const header = `
    <h2>${escapeHtml(ev.name)}</h2>
    <div class="event-meta">
      <span>📅 ${escapeHtml(dateStr)}</span>
      <span>🕒 ${escapeHtml(ev.time)} Uhr</span>
      <span>📍 ${escapeHtml(ev.location)}</span>
    </div>
    <p class="event-desc">${escapeHtml(ev.description)}</p>
    <div class="event-meta"><span>Anmeldungen: ${count} / ${ev.maxParticipants}</span></div>
  `;
  card.innerHTML = header;

  if (soldOut || hasRegistered(ev.id)) {
    if (hasRegistered(ev.id)) {
      card.insertAdjacentHTML("beforeend", '<p class="msg success">Du bist für diesen Termin bereits angemeldet.</p>');
    } else {
      card.insertAdjacentHTML("beforeend", '<div class="soldout">Ausgebucht</div>');
    }
    return card;
  }

    // Dynamisches Formular rendern
  const form = document.createElement("form");
  let formHtml = "";
  
  (ev.fields || []).forEach(f => {
    // ... (bestehender Code für die Felder) ...
  });

  // NEU: Begleitpersonen hinzufügen, falls erlaubt
  if (ev.allowGuests) {
    formHtml += `
      <label style="margin-top:1rem; border-top:1px solid #e5e7eb; padding-top:1rem;">
        Wie viele Personen melden Sie sich an (inkl. Ihnen)? <span class="required">*</span>
      </label>
      <select name="seats" id="seats-select" required style="width:100%; padding:.5rem .65rem; border:1px solid #d1d5db; border-radius:6px; font-size:1rem;">
        <option value="1">1 Person (nur ich)</option>
        <option value="2">2 Personen</option>
        <option value="3">3 Personen</option>
        <option value="4">4 Personen</option>
        <option value="5">5 Personen</option>
      </select>
    `;
  }

  form.innerHTML = `
    ${formHtml}
    <button type="submit" style="margin-top: 1rem;">Jetzt anmelden</button>
    <div class="form-msg"></div>
  `;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    const msg = form.querySelector(".form-msg");
    btn.disabled = true;
    msg.innerHTML = '<p class="msg info">Wird gesendet…</p>';

    try {
      const cntSnap = await getCountFromServer(query(regsCol, where("eventId", "==", ev.id)));
      if (cntSnap.data().count >= ev.maxParticipants) {
        msg.innerHTML = '<p class="msg error">Ausgebucht – die maximale Teilnehmerzahl ist erreicht.</p>';
        return;
      }

         const data = new FormData(form);
      const answers = {};
      (ev.fields || []).forEach(f => {
        answers[f.label] = data.get(`field_${f.label}`)?.toString().trim() || "";
      });

      // NEU: Anzahl der Plätze auslesen
      const seats = ev.allowGuests ? parseInt(data.get("seats"), 10) : 1;

      // NEU: Vor dem Speichern prüfen, ob noch genug Plätze frei sind!
      if (count + seats > ev.maxParticipants) {
        msg.innerHTML = `<p class="msg error">Nicht genug Plätze frei. Es sind nur noch ${ev.maxParticipants - count} Plätze verfügbar.</p>`;
        btn.disabled = false;
        return;
      }

      await addDoc(regsCol, {
        eventId: ev.id,
        eventName: ev.name,
        answers: answers,
        seats: seats, // NEU
        createdAt: new Date().toISOString()
      });

      markRegistered(ev.id);
      form.innerHTML = '<p class="msg success">Danke für deine Anmeldung!</p>';
    } catch (err) {
      console.error(err);
      msg.innerHTML = `<p class="msg error">Fehler: ${escapeHtml(err.message)}</p>`;
      btn.disabled = false;
    }
  });

  card.appendChild(form);
  return card;
}

loadEvents();
