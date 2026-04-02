// VU Toolkit - content.js

// ── Exam Date Scraper (vutoolkit.app/quiz + vulms pages) ──────────────────────

function scrapeExamDates() {
  const events = [];

  // Scrape from vutoolkit.app/quiz — table#exam-schedule
  // Columns: Course Code | Course Name | Type | Date (.exam-date) | Time (.exam-time)
  document.querySelectorAll("#exam-schedule tbody tr").forEach(row => {
    const code = row.querySelector("td:nth-child(1)")?.innerText.trim();
    const name = row.querySelector("td:nth-child(2)")?.innerText.trim();
    const type = row.querySelector("td:nth-child(3)")?.innerText.trim();
    const date = row.querySelector(".exam-date")?.innerText.trim();
    const time = row.querySelector(".exam-time")?.innerText.trim();

    if (code && date) {
      events.push({
        title: `${code} — ${name} (${type})`,
        date,
        time: time || ""
      });
    }
  });

  // Fallback: generic table scraper for VU LMS pages
  if (events.length === 0) {
    const datePattern = /(\d{1,2}[-\/][a-zA-Z]{3,9}[-\/]\d{2,4}|\d{1,2}\/\d{1,2}\/\d{4})/;
    document.querySelectorAll("table tr").forEach(row => {
      const cells = Array.from(row.querySelectorAll("td")).map(c => c.innerText.trim());
      if (cells.length < 2) return;
      const dateCell = cells.find(t => datePattern.test(t));
      if (dateCell) {
        const timeMatch = cells.find(t => /\d{1,2}:\d{2}\s*[APap][Mm]/.test(t));
        events.push({
          title: cells[0] || "VU Exam",
          date: dateCell,
          time: timeMatch || ""
        });
      }
    });
  }

  return events;
}

// Listen for scrape request from popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "SCRAPE_DATES") {
    sendResponse({ events: scrapeExamDates() });
  }
});

// ── Lecture bypass & quiz solver (VU LMS) ────────────────────────────────────

document.addEventListener("vu_bypass_lectures", () => {
  document.querySelectorAll(
    'button[title*="skip"], .lecture-complete-btn, input[value*="Complete"]'
  ).forEach(btn => btn.click());
});

document.addEventListener("vu_solve_quiz", () => {
  const questions = document.querySelectorAll(".quiz-question, .question-text, .question-block");
  if (!questions.length) return;
  const text = Array.from(questions).map(q => q.innerText).join("\n\n");
  window.open(`https://chat.openai.com/?q=${encodeURIComponent("Solve:\n\n" + text)}`, "_blank");
});
