import { db } from "./firebase-init.js";
import {
  collection, getDocs, addDoc, query, where,
  getCountFromServer, doc, getDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const container = document.getElementById("events-container");
const eventsCol = collection(db, "events");
const regsCol = collection(db, "registrations");

// Anmeldungen im Browser zwischenspeichern, damit ein Nutzer
// sich nicht mehrfach für denselben Termin anmelden kann.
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
  return String(s).replace(/[&<>"']/g, c => ({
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
    // Sortierung nach Datum + Uhrzeit im Frontend
    const events = [];
    snap.forEach(d => events.push({ id: d.id, ...d.data() }));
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

  const labels = ev.fieldLabels || ["Name", "E-Mail", "Bemerkung"];
  const dateStr = new Date(ev.date + "T00:00:00").toLocaleDateString("de-DE", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric"
  });

  // Aktuelle Anmeldezahl ermitteln
  let count = 0;
  try {
    const cntSnap = await getCountFromServer(
      query(regsCol, where("eventId", "==", ev.id))
    );
    count = cntSnap.data().count;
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
      card.insertAdjacentHTML("beforeend",
        '<p class="msg success">Du bist für diesen Termin bereits angemeldet.</p>');
    } else {
      card.insertAdjacentHTML("beforeend",
        '<div class="soldout">Ausgebucht</div>');
    }
    return card;
  }

  const form = document.createElement("form");
  form.innerHTML = `
    <label>${escapeHtml(labels[0])} <span class="required">*</span>
      <input type="text" name="f0" required>
    </label>
    <label>${escapeHtml(labels[1])} <span class="required">*</span>
      <input type="text" name="f1" required>
    </label>
    <label>${escapeHtml(labels[2])} <span style="color:#6b7280;font-weight:400;">(optional)</span>
      <input type="text" name="f2">
    </label>
    <button type="submit">Jetzt anmelden</button>
    <div class="form-msg"></div>
  `;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    const msg = form.querySelector(".form-msg");
    btn.disabled = true;
    msg.innerHTML = '<p class="msg info">Wird gesendet…</p>';

    try {
      // Erneute Prüfung der Teilnehmerzahl vor dem Schreiben
      const cntSnap = await getCountFromServer(
        query(regsCol, where("eventId", "==", ev.id))
      );
      if (cntSnap.data().count >= ev.maxParticipants) {
        msg.innerHTML = '<p class="msg error">Ausgebucht – die maximale Teilnehmerzahl ist erreicht.</p>';
        return;
      }

      const data = new FormData(form);
      await addDoc(regsCol, {
        eventId: ev.id,
        eventName: ev.name,
        field0: data.get("f0")?.toString().trim() || "",
        field1: data.get("f1")?.toString().trim() || "",
        field2: data.get("f2")?.toString().trim() || "",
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
