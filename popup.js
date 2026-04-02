// VU Toolkit - popup.js

const SCOPES = "https://www.googleapis.com/auth/calendar.events";

const statusEl      = document.getElementById("status");
const authSection   = document.getElementById("auth-section");
const signInSection = document.getElementById("sign-in-section");
const eventList     = document.getElementById("event-list");
const addSelectedBtn = document.getElementById("btn-add-selected");

let scrapedEvents = []; // holds events from content script

// ── Helpers ───────────────────────────────────────────────────────────────────

function setStatus(msg, type = "") {
  statusEl.textContent = msg;
  statusEl.className = "status-box " + type;
}

function getToken(interactive) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive, scopes: [SCOPES] }, (token) => {
      if (chrome.runtime.lastError || !token)
        reject(chrome.runtime.lastError?.message || "Auth failed");
      else resolve(token);
    });
  });
}

async function fetchUserInfo(token) {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: "Bearer " + token }
  });
  return res.json();
}

function showAuthUI(user) {
  signInSection.style.display = "none";
  authSection.classList.add("visible");
  setStatus("Google Calendar connected.", "success");
}

// ── Parse date string into ISO ────────────────────────────────────────────────

function parseDate(dateStr, timeStr) {
  // Try native parse first
  const combined = timeStr ? dateStr + " " + timeStr : dateStr;
  let d = new Date(combined);
  if (!isNaN(d)) return d.toISOString();

  // Handle "12-Apr-2026" format
  const months = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
  const m = dateStr.match(/(\d{1,2})[-\/]([a-zA-Z]+)[-\/](\d{4})/);
  if (m) {
    const mo = months[m[2].toLowerCase().substring(0,3)];
    if (mo !== undefined) {
      d = new Date(parseInt(m[3]), mo, parseInt(m[1]));
      if (timeStr) {
        const t = timeStr.match(/(\d{1,2}):(\d{2})\s*([APap][Mm])/);
        if (t) {
          let h = parseInt(t[1]);
          if (t[3].toLowerCase() === "pm" && h < 12) h += 12;
          if (t[3].toLowerCase() === "am" && h === 12) h = 0;
          d.setHours(h, parseInt(t[2]));
        }
      }
      if (!isNaN(d)) return d.toISOString();
    }
  }
  return null;
}

// ── Add single event to Google Calendar ──────────────────────────────────────

async function addToCalendar(token, title, isoStart) {
  const start = isoStart;
  const end   = new Date(new Date(isoStart).getTime() + 2 * 60 * 60 * 1000).toISOString();

  const event = {
    summary: "📚 " + title,
    description: "Added by VU Toolkit extension. https://vutoolkit.app",
    start: { dateTime: start, timeZone: "Asia/Karachi" },
    end:   { dateTime: end,   timeZone: "Asia/Karachi" },
    reminders: {
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 1440 }, // 1 day before
        { method: "popup", minutes: 60 }
      ]
    }
  };

  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(event)
    }
  );

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error?.message || "API error");
  }
  return res.json();
}

// ── Tabs ──────────────────────────────────────────────────────────────────────

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById("tab-" + tab.dataset.tab).classList.add("active");
  });
});

// ── Sign In ───────────────────────────────────────────────────────────────────

document.getElementById("btn-signin").addEventListener("click", async () => {
  setStatus("Connecting to Google...");
  try {
    const token = await getToken(true);
    const user  = await fetchUserInfo(token);
    chrome.storage.local.set({ calendarConnected: true, userInfo: user });
    showAuthUI(user);
  } catch (err) {
    setStatus("Sign-in failed: " + err, "error");
  }
});

// ── Sign Out ──────────────────────────────────────────────────────────────────

document.getElementById("btn-signout").addEventListener("click", () => {
  chrome.identity.getAuthToken({ interactive: false }, (token) => {
    if (token) {
      chrome.identity.removeCachedAuthToken({ token }, () => {
        fetch(`https://accounts.google.com/o/oauth2/revoke?token=${token}`);
      });
    }
  });
  chrome.storage.local.remove(["calendarConnected", "userInfo"]);
  authSection.classList.remove("visible");
  signInSection.style.display = "block";
  setStatus("Signed out.", "");
});

// ── Auto-detect: Scrape page ──────────────────────────────────────────────────

document.getElementById("btn-scrape").addEventListener("click", () => {
  setStatus("Scanning page for exam dates...");
  eventList.innerHTML = "";
  addSelectedBtn.style.display = "none";

  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) { setStatus("No active tab found.", "error"); return; }

    // Inject content script first — handles tabs already open before extension loaded
    chrome.scripting.executeScript(
      { target: { tabId: tab.id }, files: ["content.js"] },
      () => {
        if (chrome.runtime.lastError) {
          setStatus("Cannot inject on this page. Open vutoolkit.app/quiz first.", "error");
          return;
        }
        setTimeout(() => {
          chrome.tabs.sendMessage(tab.id, { type: "SCRAPE_DATES" }, (response) => {
            if (chrome.runtime.lastError || !response) {
              setStatus("Scan failed. Open vutoolkit.app/quiz then try again.", "error");
              return;
            }

            scrapedEvents = response.events || [];

            if (scrapedEvents.length === 0) {
              eventList.innerHTML = `<div class="empty-msg">No exam dates found.<br>Try opening <strong>vutoolkit.app/quiz</strong> first.</div>`;
              setStatus("No dates found on this page.", "");
              return;
            }

            scrapedEvents.forEach((ev, i) => {
              const item = document.createElement("div");
              item.className = "event-item";
              item.innerHTML = `
                <input type="checkbox" id="ev-${i}" checked />
                <label for="ev-${i}" style="cursor:pointer">
                  <div class="etitle">${ev.title}</div>
                  <div class="edate">${ev.date} ${ev.time}</div>
                </label>`;
              eventList.appendChild(item);
            });

            addSelectedBtn.style.display = "flex";
            setStatus(`Found ${scrapedEvents.length} date(s). Select and add to Calendar.`, "success");
          });
        }, 100);
      }
    );
  });
});

// ── Add selected scraped events ───────────────────────────────────────────────

document.getElementById("btn-add-selected").addEventListener("click", async () => {
  const checked = scrapedEvents.filter((_, i) =>
    document.getElementById(`ev-${i}`)?.checked
  );

  if (checked.length === 0) { setStatus("Select at least one event.", "error"); return; }

  setStatus(`Adding ${checked.length} event(s)...`);

  try {
    const token = await getToken(false);
    let added = 0, failed = 0;

    for (const ev of checked) {
      const iso = parseDate(ev.date, ev.time);
      if (!iso) { failed++; continue; }
      try {
        await addToCalendar(token, ev.title, iso);
        added++;
      } catch { failed++; }
    }

    const msg = `✅ ${added} event(s) added to Google Calendar` + (failed ? ` (${failed} skipped — bad date format)` : "");
    setStatus(msg, "success");
    addSelectedBtn.style.display = "none";
    eventList.innerHTML = `<div class="empty-msg">${msg}</div>`;

  } catch (err) {
    setStatus("Failed: " + err, "error");
  }
});

// ── Manual add ────────────────────────────────────────────────────────────────

document.getElementById("btn-add-manual").addEventListener("click", async () => {
  const title   = document.getElementById("exam-title").value.trim();
  const dateVal = document.getElementById("exam-date").value;

  if (!title)   { setStatus("Enter a title.", "error"); return; }
  if (!dateVal) { setStatus("Pick a date and time.", "error"); return; }

  setStatus("Adding to Google Calendar...");
  try {
    const token = await getToken(false);
    const iso   = new Date(dateVal).toISOString();
    await addToCalendar(token, title, iso);
    document.getElementById("exam-title").value = "";
    document.getElementById("exam-date").value  = "";
    setStatus(`✅ "${title}" added to Google Calendar!`, "success");
  } catch (err) {
    setStatus("Failed: " + err.message, "error");
  }
});

// ── Restore session ───────────────────────────────────────────────────────────

chrome.storage.local.get(["calendarConnected", "userInfo"], ({ calendarConnected, userInfo }) => {
  if (calendarConnected && userInfo) showAuthUI(userInfo);
});

// Hide icon if it fails to load (no inline handlers allowed in extensions)
const headerIcon = document.getElementById("header-icon");
if (headerIcon) {
  headerIcon.addEventListener("error", () => { headerIcon.style.display = "none"; });
}
