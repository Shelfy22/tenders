let records = [];

const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const formatDate = (value) => value ? new Date(value).toLocaleString("ru-RU") : "—";

function safeExternalLink(value) {
  try {
    const url = new URL(String(value ?? ""));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function load() {
  const response = await fetch("/api/holdings");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Не удалось загрузить базу");
  records = data.records;
  renderRecords();
}

function renderRecords() {
  const term = document.querySelector("#search").value.trim().toLowerCase();
  const filtered = records.filter((row) => {
    const haystack = [row.card.holdingName, row.card.tenderUrl, row.card.status, row.card.statusReason].join(" ").toLowerCase();
    return haystack.includes(term);
  });

  document.querySelector("#records").innerHTML = filtered.length ? filtered.map((row, index) => {
    const tenderUrl = safeExternalLink(row.card.tenderUrl);
    return `
      <tr data-id="${row.id}" tabindex="0">
        <td>${index + 1}</td><td>${formatDate(row.createdAt)}</td><td>${escapeHtml(row.card.holdingName) || "—"}</td>
        <td>${escapeHtml(row.card.submissionDeadline) || "—"}</td><td>${escapeHtml(row.card.status) || "—"}</td>
        <td>${escapeHtml(row.card.statusReason) || "—"}</td>
        <td>${tenderUrl ? `<a href="${escapeHtml(tenderUrl)}" target="_blank" rel="noreferrer" onclick="event.stopPropagation()">Открыть ссылку</a>` : "—"}</td>
        <td><a class="card-link" href="/card.html?id=${row.id}">Открыть карточку</a></td>
      </tr>`;
  }).join("") : '<tr><td colspan="8" class="empty">Записей пока нет</td></tr>';
}

document.querySelector("#upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = document.querySelector("#upload-message");
  const formData = new FormData(event.currentTarget);
  message.textContent = "Загружаем файл…";
  try {
    const response = await fetch("/api/holdings/import", { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    message.textContent = `Добавлено записей: ${data.imported}.`;
    event.currentTarget.reset();
    await load();
  } catch (error) {
    message.textContent = error.message || "Не удалось загрузить файл";
  }
});

document.querySelector("#search").addEventListener("input", renderRecords);
document.querySelector("#records").addEventListener("click", (event) => {
  if (event.target.closest("a")) return;
  const row = event.target.closest("tr[data-id]");
  if (row) window.location.href = `/card.html?id=${row.dataset.id}`;
});
document.querySelector("#records").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const row = event.target.closest("tr[data-id]");
  if (row) window.location.href = `/card.html?id=${row.dataset.id}`;
});

load().catch((error) => {
  document.querySelector("#upload-message").textContent = error.message || "Не удалось загрузить базу";
});
