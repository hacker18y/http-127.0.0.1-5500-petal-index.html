
const STORAGE_KEY = "petal-wellbeing-v1";

const todayKey = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));

    if (!saved) {
      return { medications: [], days: {} };
    }

    // Migrate the original version's intake records.
    Object.values(saved.days || {}).forEach(day => {
      if (Array.isArray(day.taken)) {
        const oldTaken = day.taken;
        day.medications = day.medications || {};

        oldTaken.forEach(id => {
          const med = (saved.medications || []).find(m => m.id === id);
          day.medications[id] = {
            name: med ? med.name : "Medication",
            status: "taken"
          };
        });

        delete day.taken;
      }

      day.medications = day.medications || {};
    });

    return {
      medications: saved.medications || [],
      days: saved.days || {}
    };
  } catch {
    return { medications: [], days: {} };
  }
}

let data = loadData();
const today = todayKey();

function getDay(date) {
  if (!data.days[date]) {
    data.days[date] = {
      medications: {},
      mood: "",
      symptoms: "",
      journal: ""
    };
  }

  return data.days[date];
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// MEDICATION FORM

const form = document.getElementById("med-form");
const medicationList = document.getElementById("medication-list");

document.getElementById("show-med-form").addEventListener("click", () => {
  form.reset();
  delete form.dataset.editingId;
  form.classList.remove("hidden");
  document.getElementById("med-name").focus();
});

document.getElementById("cancel-med").addEventListener("click", () => {
  form.reset();
  delete form.dataset.editingId;
  form.classList.add("hidden");
});

form.addEventListener("submit", event => {
  event.preventDefault();

  const formData = new FormData(form);
  const editingId = form.dataset.editingId;

  const medication = {
    name: formData.get("name").trim(),
    time: formData.get("time"),
    instructions: formData.get("instructions").trim()
  };

  if (editingId) {
    const existing = data.medications.find(m => m.id === editingId);

    if (existing) {
      Object.assign(existing, medication);
    }
  } else {
    const newMedication = {
      id: crypto.randomUUID(),
      ...medication
    };

    data.medications.push(newMedication);

    // Create a pending record for today.
    getDay(today).medications[newMedication.id] = {
      name: newMedication.name,
      status: "pending"
    };
  }

  // Update the displayed name in today's record after editing.
  if (editingId) {
    Object.values(data.days).forEach(day => {
      if (day.medications?.[editingId]) {
        day.medications[editingId].name = medication.name;
      }
    });
  }

  saveData();
  form.reset();
  delete form.dataset.editingId;
  form.classList.add("hidden");

  renderMedications();
  renderHistory();
});

// MEDICATION DISPLAY

function renderMedications() {
  medicationList.innerHTML = "";

  const empty = document.getElementById("empty-medications");
  empty.classList.toggle("hidden", data.medications.length > 0);

  const dailyRecords = getDay(today).medications;

  data.medications.forEach(med => {
    const record = dailyRecords[med.id] || {
      name: med.name,
      status: "pending"
    };

    const statusLabels = {
      pending: "Not logged",
      taken: "Taken ✓",
      skipped: "Skipped"
    };

    const row = document.createElement("article");
    row.className = "card med-row";

    row.innerHTML = `
      <div>
        <div class="med-name">${escapeHTML(med.name)}</div>
        <div class="med-meta">
          ${escapeHTML(med.time || "No time set")}
          ${med.instructions ? " · " + escapeHTML(med.instructions) : ""}
        </div>
        <div class="med-status status-${record.status}">
          ${statusLabels[record.status] || "Not logged"}
        </div>
      </div>

      <div class="med-actions">
        <button class="button button-small"
          data-status="taken" data-id="${med.id}">
          Taken
        </button>

        <button class="icon-button"
          data-status="skipped" data-id="${med.id}">
          Skip
        </button>

        <button class="icon-button"
          data-edit="${med.id}" title="Edit medication">
          Edit
        </button>

        <button class="icon-button"
          data-delete="${med.id}" title="Delete medication">
          ×
        </button>
      </div>
    `;

    medicationList.appendChild(row);
  });
}

// RECORD INTAKE STATUS

medicationList.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;

  const id = button.dataset.id;
  const status = button.dataset.status;

  if (id && status) {
    const med = data.medications.find(m => m.id === id);
    if (!med) return;

    getDay(today).medications[id] = {
      name: med.name,
      status
    };

    saveData();
    renderMedications();
    renderHistory();
  }

  // EDIT MEDICATION

  const editId = button.dataset.edit;

  if (editId) {
    const med = data.medications.find(m => m.id === editId);
    if (!med) return;

    document.getElementById("med-name").value = med.name;
    document.getElementById("med-time").value = med.time || "";
    document.getElementById("med-instructions").value =
      med.instructions || "";

    form.dataset.editingId = editId;
    form.classList.remove("hidden");
    document.getElementById("med-name").focus();
  }

  // DELETE MEDICATION

  const deleteId = button.dataset.delete;

  if (deleteId) {
    const confirmed = confirm("Delete this medication from your list?");

    if (!confirmed) return;

    data.medications = data.medications.filter(
      med => med.id !== deleteId
    );

    // Keep historical records intact.
    saveData();
    renderMedications();
    renderHistory();
  }
});

// MEDICATION HISTORY

const historyDate = document.getElementById("history-date");

historyDate.value = today;
historyDate.max = today;

historyDate.addEventListener("change", renderHistory);

function renderHistory() {
  const selectedDate = historyDate.value || today;
  const historyList = document.getElementById("history-list");

  historyList.innerHTML = "";

  const day = data.days[selectedDate];

  if (!day || Object.keys(day.medications || {}).length === 0) {
    historyList.innerHTML =
      '<p class="empty-state">No medication records for this date.</p>';
    return;
  }

  Object.values(day.medications).forEach(record => {
    const labels = {
      taken: "Taken ✓",
      skipped: "Skipped",
      pending: "Not logged"
    };

    const item = document.createElement("div");
    item.className = "med-row";
    item.innerHTML = `
      <div>
        <div class="med-name">${escapeHTML(record.name)}</div>
        <div class="med-meta">${labels[record.status] || "Not logged"}</div>
      </div>
    `;

    historyList.appendChild(item);
  });
}

// MOOD TRACKER

document.getElementById("mood-options").addEventListener("click", event => {
  const button = event.target.closest("[data-mood]");
  if (!button) return;

  getDay(today).mood = button.dataset.mood;
  saveData();
  renderMood();
});

function renderMood() {
  const mood = getDay(today).mood;

  document.querySelectorAll(".mood-option").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.mood === mood
    );
  });

  document.getElementById("mood-saved").textContent =
    mood ? `Today's mood saved: ${mood}.` : "";
}

// SYMPTOMS AND JOURNAL

const symptomsInput = document.getElementById("symptoms");
const journalInput = document.getElementById("journal");

symptomsInput.value = getDay(today).symptoms || "";
journalInput.value = getDay(today).journal || "";

document.getElementById("notes-form").addEventListener("submit", event => {
  event.preventDefault();

  getDay(today).symptoms = symptomsInput.value.trim();
  getDay(today).journal = journalInput.value.trim();

  saveData();

  document.getElementById("notes-saved").textContent =
    "Today's check-in has been saved.";
});
// Give existing medications a pending record for today.
data.medications.forEach(med => {
  if (!getDay(today).medications[med.id]) {
    getDay(today).medications[med.id] = {
      name: med.name,
      status: "pending"
    };
  }
});
// INITIAL DISPLAY

renderMedications();
renderMood();
renderHistory();
saveData();
// Register Petal's service worker.

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration =
        await navigator.serviceWorker.register("./service-worker.js");

      console.log("Petal service worker registered!", registration);
    } catch (error) {
      console.error("Service worker registration failed:", error);
    }
  });
}