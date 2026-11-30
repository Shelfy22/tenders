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
let recordId = null;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const formatDate = (value) => value ? new Date(value).toLocaleString("ru-RU") : "—";

function optionMarkup(options, value) {
  return options.map((item) => `<option value="${escapeHtml(item)}" ${item === value ? "selected" : ""}>${escapeHtml(item) || "Выберите…"}</option>`).join("");
}

function renderCard(record) {
  document.title = `${record.card.holdingName || "Карточка конкурса"} | Конкурсы холдингов`;
  document.querySelector("#card-title").textContent = record.card.holdingName || `Конкурс #${record.id}`;
  document.querySelector("#card-meta").textContent = `Запись #${record.id}. Добавлена: ${formatDate(record.createdAt)}`;
  document.querySelector("#card-form").innerHTML = fields.map(([key, label, type]) => {
    const value = record.card[key] ?? "";
    if (type === "textarea") return `<label class="full"><span>${label}</span><textarea name="${key}" rows="5">${escapeHtml(value)}</textarea></label>`;
    if (type === "select") return `<label><span>${label}</span><select name="${key}">${optionMarkup(key === "status" ? statusOptions : reasonOptions, value)}</select></label>`;
    return `<label><span>${label}</span><input name="${key}" type="${type}" value="${escapeHtml(value)}" /></label>`;
  }).join("");
}

async function loadCard() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id || !/^\d+$/.test(id)) throw new Error("Не указан номер записи");
  recordId = id;
  const response = await fetch(`/api/holdings/${id}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Не удалось загрузить карточку");
  renderCard(data);
}

document.querySelector("#save-card").addEventListener("click", async () => {
  if (!recordId) return;
  const message = document.querySelector("#save-message");
  const card = Object.fromEntries(new FormData(document.querySelector("#card-form")).entries());
  message.textContent = "Сохраняем…";
  try {
    const response = await fetch(`/api/holdings/${recordId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ card })
    });
    const record = await response.json();
    if (!response.ok) throw new Error(record.error);
    renderCard(record);
    message.textContent = "Карточка сохранена.";
  } catch (error) {
    message.textContent = error.message || "Не удалось сохранить карточку";
  }
});

loadCard().catch((error) => {
  document.querySelector("#card-title").textContent = "Карточка недоступна";
  document.querySelector("#card-meta").textContent = error.message || "Не удалось загрузить запись";
  document.querySelector("#save-card").disabled = true;
});
