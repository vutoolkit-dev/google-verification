// VU Toolkit - background.js (Service Worker)

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.tabs.create({ url: "https://vutoolkit.app/installed" });
  } else if (reason === "update") {
    chrome.tabs.create({ url: "https://vutoolkit.app/update" });
  }
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "EVENT_CREATED") {
    // Store created event IDs so we can manage them later
    chrome.storage.local.get({ createdEvents: [] }, ({ createdEvents }) => {
      createdEvents.push(msg.eventId);
      chrome.storage.local.set({ createdEvents });
    });
  }
});
