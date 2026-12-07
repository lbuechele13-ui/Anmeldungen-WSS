rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Termine: alle dürfen lesen, nur eingeloggte Admins dürfen schreiben
    match /events/{eventId} {
      allow read: if true;
      allow create, update, delete: if request.auth != null;
    }

    // Anmeldungen: jeder darf schreiben (öffentliche Anmeldung),
    // nur der Admin darf lesen und löschen
    match /registrations/{regId} {
      allow create: if request.resource.data.keys().hasAll(
        ['eventId','eventName','field0','field1','field2','createdAt']
      );
      allow read, delete: if request.auth != null;
      allow update: if false;
    }
  }
}