import express from "express";
import multer from "multer";
import pg from "pg";
import XLSX from "xlsx";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 4000);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgresql://holdings:holdings_password@holding-postgres:5432/holding_companies"
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const emptyCard = () => ({
  submissionStart: "",
  submissionDeadline: "",
  holdingName: "",
  deliveryTerms: "",
  tenderUrl: "",
  paymentDeferral: "",
  status: "",
  statusReason: "",
  statusNote: "",
  deliveryNote: ""
});

const aliases = {
  submissionStart: ["дата начала подачи предложения", "дата начала подачи предложений", "начало подачи", "дата начала подачи"],
  submissionDeadline: ["дата окончания подачи предложения", "дата окончания подачи предложений", "окончание подачи", "срок подачи предложения", "срок закрытия для заявок"],
  holdingName: ["название холдинга", "холдинг", "заказчик"],
  deliveryTerms: ["условия поставки", "условия отгрузки", "инкотерм"],
  tenderUrl: ["ссылка", "ссылка на источник", "ссылка на конкурс", "ссылка на тендер", "url"],
  paymentDeferral: ["отсрочка оплаты", "условия оплаты", "отсрочка платежа"],
  status: ["статус", "статус тендера"],
  statusReason: ["причина статуса", "причина отказа"],
  statusNote: ["примечание к статусу", "комментарий к статусу"],
  deliveryNote: ["примечание к поставке", "комментарий к поставке"]
};

function normalizeKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[\s_.-]+/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function text(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function cardFromRecord(record) {
  const card = emptyCard();
  const entries = Object.entries(record ?? {});
  for (const [field, names] of Object.entries(aliases)) {
    const normalizedNames = names.map(normalizeKey);
    const entry = entries.find(([key]) => normalizedNames.includes(normalizeKey(key)));
    if (entry) card[field] = text(entry[1]);
    if (!card[field] && field in (record ?? {})) card[field] = text(record[field]);
  }
  return card;
}

function serialize(row) {
  return {
    id: row.id,
    source: row.source,
    card: { ...emptyCard(), ...row.card },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS holdings (
      id SERIAL PRIMARY KEY,
      source JSONB NOT NULL DEFAULT '{}'::jsonb,
      card JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_holdings_created_at ON holdings(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_holdings_card_holding ON holdings ((card->>'holdingName'));
  `);
}

async function insertRecords(records) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const source of records) {
      const card = cardFromRecord(source);
      await client.query("INSERT INTO holdings(source, card) VALUES($1, $2)", [source, card]);
    }
    await client.query("COMMIT");
    return records.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/api/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    next(error);
  }
});

app.get("/api/holdings", async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT id, source, card, created_at, updated_at FROM holdings ORDER BY created_at DESC, id DESC");
    res.json({ records: result.rows.map(serialize) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/holdings/:id", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT id, source, card, created_at, updated_at FROM holdings WHERE id = $1", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Запись не найдена" });
    res.json(serialize(result.rows[0]));
  } catch (error) {
    next(error);
  }
});

app.put("/api/holdings/:id", async (req, res, next) => {
  try {
    const current = await pool.query("SELECT card FROM holdings WHERE id = $1", [req.params.id]);
    if (!current.rowCount) return res.status(404).json({ error: "Запись не найдена" });
    const card = { ...emptyCard(), ...current.rows[0].card, ...(req.body?.card ?? {}) };
    const result = await pool.query(
      "UPDATE holdings SET card = $1, updated_at = now() WHERE id = $2 RETURNING id, source, card, created_at, updated_at",
      [card, req.params.id]
    );
    res.json(serialize(result.rows[0]));
  } catch (error) {
    next(error);
  }
});

app.post("/api/holdings/import", upload.single("file"), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: "Прикрепите Excel- или CSV-файл" });
  try {
    const workbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: true });
    const sheetName = workbook.SheetNames.find((name) => workbook.Sheets[name]["!ref"]);
    if (!sheetName) return res.status(400).json({ error: "В файле нет заполненных листов" });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "", raw: false });
    if (!rows.length) return res.status(400).json({ error: "В файле нет строк с данными" });
    const imported = await insertRecords(rows);
    res.status(201).json({ imported, sheetName });
  } catch (error) {
    next(error);
  }
});

app.post("/api/holdings/ingest", async (req, res, next) => {
  try {
    const records = Array.isArray(req.body?.records) ? req.body.records : [req.body];
    const valid = records.filter((item) => item && typeof item === "object" && !Array.isArray(item));
    if (!valid.length) return res.status(400).json({ error: "Передайте объект или массив records" });
    const imported = await insertRecords(valid);
    res.status(201).json({ imported });
  } catch (error) {
    next(error);
  }
});

app.get("/{*splat}", (_req, res) => res.sendFile(path.join(__dirname, "..", "public", "index.html")));

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Внутренняя ошибка сервиса" });
});

init()
  .then(() => app.listen(port, () => console.log(`Holding companies: http://localhost:${port}`)))
  .catch((error) => {
    console.error("Не удалось подключить базу данных", error);
    process.exit(1);
  });
