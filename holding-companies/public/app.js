const fields = [
  ["submissionStart", "Дата начала подачи предложения", "text"],
  ["submissionDeadline", "Дата окончания подачи предложения", "text"],
  ["holdingName", "Название холдинга", "text"],
  ["deliveryTerms", "Условия поставки", "textarea"],
  ["tenderUrl", "Ссылка", "url"],
  ["paymentDeferral", "Отсрочка оплаты", "text"],
  ["status", "Статус", "select"],
  ["statusReason", "Причина статуса", "select"],
  ["statusNote", "Примечание к статусу", "textarea"],
  ["deliveryNote", "Примечание к поставке", "textarea"]
];
const statusOptions = ["", "Согласовано", "Отказано"];
const reasonOptions = [
  "",
  "Не проходим по сроку поставки",
  "Поставка в удалённые территории",
  "Консигнация / хранение у Покупателя за счёт Поставщика",
  "Оборудование 35 кВ и выше",
  "Частотный привод 6–10 кВ",
  "Ремкомплект / ЗИП / продукция по чертежу",
  "Военная приёмка",
  "Атомная приёмка",
  "Поставка с работами",
  "Лот неделимый: не можем скомплектовать более 20% номенклатуры"
];
let records = [];
let selected = null;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const formatDate = (value) => value ? new Date(value).toLocaleString("ru-RU") : "—";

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
  document.querySelector("#records").innerHTML = filtered.length ? filtered.map((row, index) => `
    <tr data-id="${row.id}" tabindex="0">
      <td>${index + 1}</td><td>${formatDate(row.createdAt)}</td><td>${escapeHtml(row.card.holdingName) || "—"}</td>
      <td>${escapeHtml(row.card.submissionDeadline) || "—"}</td><td>${escapeHtml(row.card.status) || "—"}</td>
      <td>${escapeHtml(row.card.statusReason) || "—"}</td>
      <td>${row.card.tenderUrl ? `<a href="${escapeHtml(row.card.tenderUrl)}" target="_blank" rel="noreferrer" onclick="event.stopPropagation()">Открыть</a>` : "—"}</td>
    </tr>`).join("") : '<tr><td colspan="7" class="empty">Записей пока нет</td></tr>';
}

function optionMarkup(options, value) {
  return options.map((item) => `<option value="${escapeHtml(item)}" ${item === value ? "selected" : ""}>${escapeHtml(item) || "Выберите…"}</option>`).join("");
}

function openCard(id) {
  selected = records.find((row) => row.id === Number(id));
  if (!selected) return;
  document.querySelector("#card-title").textContent = selected.card.holdingName || `Конкурс #${selected.id}`;
  document.querySelector("#card-form").innerHTML = fields.map(([key, label, type]) => {
    const value = selected.card[key] ?? "";
    if (type === "textarea") return `<label class="full"><span>${label}</span><textarea name="${key}" rows="4">${escapeHtml(value)}</textarea></label>`;
    if (type === "select") return `<label><span>${label}</span><select name="${key}">${optionMarkup(key === "status" ? statusOptions : reasonOptions, value)}</select></label>`;
    return `<label><span>${label}</span><input name="${key}" type="${type}" value="${escapeHtml(value)}" /></label>`;
  }).join("");
  document.querySelector("#card-section").classList.remove("hidden");
  document.querySelector("#card-section").scrollIntoView({ behavior: "smooth", block: "start" });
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
  } catch (error) { message.textContent = error.message || "Не удалось загрузить файл"; }
});

document.querySelector("#search").addEventListener("input", renderRecords);
document.querySelector("#records").addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-id]");
  if (row) openCard(row.dataset.id);
});
document.querySelector("#records").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const row = event.target.closest("tr[data-id]");
    if (row) openCard(row.dataset.id);
  }
});
document.querySelector("#close-card").addEventListener("click", () => document.querySelector("#card-section").classList.add("hidden"));
document.querySelector("#save-card").addEventListener("click", async () => {
  if (!selected) return;
  const form = new FormData(document.querySelector("#card-form"));
  const card = Object.fromEntries(form.entries());
  const message = document.querySelector("#save-message");
  message.textContent = "Сохраняем…";
  try {
    const response = await fetch(`/api/holdings/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ card }) });
    const updated = await response.json();
    if (!response.ok) throw new Error(updated.error);
    records = records.map((row) => row.id === updated.id ? updated : row);
    selected = updated;
    renderRecords();
    message.textContent = "Карточка сохранена.";
  } catch (error) { message.textContent = error.message || "Не удалось сохранить карточку"; }
});

load().catch((error) => { document.querySelector("#upload-message").textContent = error.message || "Не удалось загрузить базу"; });
