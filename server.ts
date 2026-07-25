import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import fs from "fs";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import crypto from "crypto";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  // Railway (and most PaaS hosts) put the app behind a reverse proxy, which adds an
  // X-Forwarded-For header. By default Express doesn't trust that header, which makes
  // express-rate-limit throw ERR_ERL_UNEXPECTED_X_FORWARDED_FOR. Trusting the first
  // hop tells Express/rate-limit to use that header safely for the real client IP.
  app.set("trust proxy", 1);

  // --- Security: HTTP hardening headers ---
  app.use(
    helmet({
      contentSecurityPolicy: false, // disabled to avoid breaking Vite/inline styles; can be tightened later
    })
  );

  // --- Security: simple site-wide password protection ---
  // Set APP_USERNAME and APP_PASSWORD as environment variables on Railway to enable.
  // Telegram webhook endpoint is exempt (Telegram can't send a browser login).
  const APP_USERNAME = process.env.APP_USERNAME;
  const APP_PASSWORD = process.env.APP_PASSWORD;

  if (APP_USERNAME && APP_PASSWORD) {
    app.use((req, res, next) => {
      if (req.path === "/api/telegram-webhook") return next();

      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Basic ")) {
        res.setHeader("WWW-Authenticate", 'Basic realm="Restricted"');
        return res.status(401).send("Authentication required.");
      }
      const decoded = Buffer.from(authHeader.split(" ")[1], "base64").toString("utf-8");
      const [user, pass] = decoded.split(":");

      const usersMatch =
        user.length === APP_USERNAME.length &&
        crypto.timingSafeEqual(Buffer.from(user), Buffer.from(APP_USERNAME));
      const passMatch =
        pass && pass.length === APP_PASSWORD.length &&
        crypto.timingSafeEqual(Buffer.from(pass), Buffer.from(APP_PASSWORD));

      if (usersMatch && passMatch) return next();

      res.setHeader("WWW-Authenticate", 'Basic realm="Restricted"');
      return res.status(401).send("Invalid credentials.");
    });
  } else {
    console.warn(
      "⚠️  APP_USERNAME / APP_PASSWORD are not set — the app is publicly accessible with no login. Set both environment variables to protect it."
    );
  }

  // --- Security: rate limiting ---
  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api/", generalLimiter);

  // Stricter limit on the image-extraction endpoint since OCR is CPU-heavy
  const extractLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "تعداد درخواست‌های پردازش تصویر بیش از حد مجاز است. لطفاً بعداً تلاش کنید." },
  });
  app.use("/api/extract-items", extractLimiter);

  // Increase payload limit to handle base64 images
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // --- Local OCR (Tesseract) — no external AI API, no API key, no per-call cost ---
  // Confirm the `tesseract` binary is actually installed so we can fail fast with a
  // clear message instead of a confusing ENOENT the first time someone uploads a photo.
  let tesseractAvailable = true;
  execFileAsync("tesseract", ["--version"]).catch(() => {
    tesseractAvailable = false;
    console.warn(
      "⚠️  'tesseract' binary not found on PATH — image extraction will fail. Install it with " +
        "'apt-get install tesseract-ocr tesseract-ocr-fas' (already included in the provided Dockerfile)."
    );
  });

  // Hard ceiling on how long we'll wait for OCR to finish before giving up and
  // replying with our own JSON error, so a stuck/slow recognition can't hang the request.
  async function withSoftTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      clearTimeout(timer!);
    }
  }

  // Persian/Arabic-Indic digits → ASCII, so extracted numbers parse correctly
  function normalizeDigits(value: string): string {
    const map: Record<string, string> = {
      "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
      "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    };
    return (value || "").replace(/[۰-۹٠-٩]/g, (d) => map[d] || d);
  }

  interface OcrWord {
    left: number;
    top: number;
    width: number;
    height: number;
    text: string;
  }
  interface OcrLine {
    top: number;
    text: string;
    words: OcrWord[];
  }

  // Run the native tesseract CLI on an image file and return its TSV output
  // (word-level text + bounding boxes), which lets us rebuild rows/columns of
  // the printed form without needing any AI vision model.
  async function runTesseractTsv(imagePath: string): Promise<string> {
    const { stdout } = await execFileAsync(
      "tesseract",
      [imagePath, "stdout", "-l", "fas+eng", "--psm", "6", "-c", "preserve_interword_spaces=1", "tsv"],
      { maxBuffer: 1024 * 1024 * 20 }
    );
    return stdout;
  }

  // Parse tesseract's TSV output into text lines, each carrying its words with
  // pixel positions (needed to reconstruct table columns further down).
  function parseTsvIntoLines(tsv: string): OcrLine[] {
    const rows = tsv.split("\n").map((r) => r.split("\t"));
    if (rows.length === 0) return [];
    const header = rows[0];
    const idx = (col: string) => header.indexOf(col);
    const iLevel = idx("level"), iBlock = idx("block_num"), iPar = idx("par_num"), iLine = idx("line_num");
    const iLeft = idx("left"), iTop = idx("top"), iWidth = idx("width"), iHeight = idx("height");
    const iConf = idx("conf"), iText = idx("text");

    const lineMap = new Map<string, OcrWord[]>();
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      if (cols.length <= iText) continue;
      if (parseInt(cols[iLevel], 10) !== 5) continue; // level 5 = word
      const text = (cols[iText] || "").trim();
      const conf = parseFloat(cols[iConf]);
      if (!text || (Number.isFinite(conf) && conf < 0)) continue;

      const key = `${cols[iBlock]}-${cols[iPar]}-${cols[iLine]}`;
      const word: OcrWord = {
        left: parseInt(cols[iLeft], 10) || 0,
        top: parseInt(cols[iTop], 10) || 0,
        width: parseInt(cols[iWidth], 10) || 0,
        height: parseInt(cols[iHeight], 10) || 0,
        text,
      };
      if (!lineMap.has(key)) lineMap.set(key, []);
      lineMap.get(key)!.push(word);
    }

    const lines: OcrLine[] = [];
    lineMap.forEach((words) => {
      words.sort((a, b) => a.left - b.left);
      const top = Math.min(...words.map((w) => w.top));
      lines.push({ top, words, text: words.map((w) => w.text).join(" ") });
    });
    // Reading order: top-to-bottom
    lines.sort((a, b) => a.top - b.top);
    return lines;
  }

  // Pull a value out of the first line matching one of `keywords`, taking
  // whatever text remains on that line after stripping the keyword itself.
  function extractFieldAfterKeyword(lines: OcrLine[], keywords: string[], stopIndex = lines.length): string {
    for (let i = 0; i < Math.min(stopIndex, lines.length); i++) {
      const line = lines[i];
      const hit = keywords.find((kw) => line.text.includes(kw));
      if (hit) {
        const remainder = line.text.replace(hit, "").replace(/[:：]/g, "").trim();
        if (remainder) return remainder;
        // Label was on its own line — the value is very likely the next line
        if (lines[i + 1]) return lines[i + 1].text.trim();
      }
    }
    return "";
  }

  // Column keyword groups used both to detect the item-table header row and to
  // label each of its columns once found.
  const COLUMN_KEYWORDS = {
    code: ["کد", "پارت", "شماره فنی"],
    name: ["شرح", "نام کالا", "نام", "کالا"],
    qty: ["تعداد", "مقدار", "درخواستی"],
    unit: ["واحد"],
  } as const;

  function detectTableHeaderIndex(lines: OcrLine[]): number {
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].text;
      let groupsMatched = 0;
      (Object.keys(COLUMN_KEYWORDS) as (keyof typeof COLUMN_KEYWORDS)[]).forEach((key) => {
        if (COLUMN_KEYWORDS[key].some((kw) => text.includes(kw))) groupsMatched++;
      });
      // Require at least 2 column keywords together — a single top-of-form
      // field like "واحد: عملیات حفاری" only ever matches one.
      if (groupsMatched >= 2) return i;
    }
    return -1;
  }

  const FOOTER_STOP_KEYWORDS = ["امضا", "توضیحات", "ملاحظات", "تایید نهایی", "مهر"];

  // Rebuild each item row's columns from the header row's keyword x-positions,
  // assigning every word on the row to its nearest column anchor.
  function extractItemsFromTable(lines: OcrLine[]): { partNumber: string; name: string; requested: number; unit: string }[] {
    const headerIdx = detectTableHeaderIndex(lines);
    if (headerIdx === -1) return [];

    const headerLine = lines[headerIdx];
    type ColKey = keyof typeof COLUMN_KEYWORDS;
    const anchors: { key: ColKey; left: number }[] = [];
    (Object.keys(COLUMN_KEYWORDS) as ColKey[]).forEach((key) => {
      const word = headerLine.words.find((w) => COLUMN_KEYWORDS[key].some((kw) => kw.includes(w.text) || w.text.includes(kw)));
      if (word) anchors.push({ key, left: word.left });
    });
    if (anchors.length === 0) return [];
    anchors.sort((a, b) => a.left - b.left);

    const items: { partNumber: string; name: string; requested: number; unit: string }[] = [];

    for (let i = headerIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (FOOTER_STOP_KEYWORDS.some((kw) => line.text.includes(kw))) break;
      if (line.words.length === 0) continue;

      const cells: Record<ColKey, string[]> = { code: [], name: [], qty: [], unit: [] };
      line.words.forEach((w) => {
        let nearest = anchors[0];
        let best = Math.abs(w.left - anchors[0].left);
        for (const a of anchors) {
          const d = Math.abs(w.left - a.left);
          if (d < best) { best = d; nearest = a; }
        }
        cells[nearest.key].push(w.text);
      });

      const name = cells.name.join(" ").trim();
      if (!name) continue; // likely a stray table-border/ruler line, not a real item row

      const qtyRaw = normalizeDigits(cells.qty.join(" "));
      const qtyMatch = qtyRaw.match(/\d+/);
      const requested = qtyMatch ? parseInt(qtyMatch[0], 10) : 1;

      items.push({
        partNumber: cells.code.join(" ").trim(),
        name,
        requested: Number.isFinite(requested) && requested > 0 ? requested : 1,
        unit: cells.unit.join(" ").trim(),
      });
    }

    return items;
  }

  // API Endpoint: Extract items from a printed/typed request-form image using
  // local OCR only — no AI vision model, no API key, no external service call.
  app.post("/api/extract-items", async (req: express.Request, res: express.Response) => {
    if (!tesseractAvailable) {
      return res.status(500).json({
        error: "موتور OCR (tesseract) روی سرور نصب نیست. لطفاً بسته‌های tesseract-ocr و tesseract-ocr-fas را نصب کنید.",
      });
    }

    const { image, mimeType } = req.body;
    if (!image) {
      return res.status(400).json({ error: "تصویری دریافت نشد. لطفا تصویر درخواست را ارسال نمایید." });
    }

    const ext = /png/i.test(mimeType || "") ? "png" : "jpg";
    const tmpPath = path.join(os.tmpdir(), `req-scan-${crypto.randomBytes(8).toString("hex")}.${ext}`);

    try {
      await fs.promises.writeFile(tmpPath, Buffer.from(image, "base64"));

      const tsv = await withSoftTimeout(runTesseractTsv(tmpPath), 20000, "زمان پردازش تصویر بیش از حد طول کشید.");
      const lines = parseTsvIntoLines(tsv);

      if (lines.length === 0) {
        return res.status(422).json({
          error: "هیچ متنی از تصویر خوانده نشد. لطفاً تصویر واضح‌تر و با نور کافی از برگه بارگذاری کنید.",
        });
      }

      const headerIdx = detectTableHeaderIndex(lines);
      const searchScope = headerIdx === -1 ? lines.length : headerIdx;

      const reqNoRaw = extractFieldAfterKeyword(lines, ["شماره درخواست", "شماره سند", "شماره"], searchScope);
      const reqNoDigits = normalizeDigits(reqNoRaw).match(/\d{4,6}/);

      const dateRaw = extractFieldAfterKeyword(lines, ["تاریخ"], searchScope);
      const dateMatch = normalizeDigits(dateRaw).match(/\d{1,4}[\/-]\d{1,2}[\/-]\d{1,4}/);

      const seniorSupervisor = extractFieldAfterKeyword(
        lines,
        ["ارشد مربوطه", "سرپرست", "ناظر ارشد", "درخواست‌کننده", "درخواست کننده", "ارشد"],
        searchScope
      );
      const requestingUnit = extractFieldAfterKeyword(lines, ["واحد درخواست‌کننده", "واحد درخواست کننده", "واحد"], searchScope);

      const items = extractItemsFromTable(lines);

      res.json({
        reqNo: reqNoDigits ? reqNoDigits[0] : "",
        date: dateMatch ? dateMatch[0] : dateRaw,
        seniorSupervisor,
        requestingUnit,
        items,
      });
    } catch (error: any) {
      console.error("Error extracting items from image:", error);
      const isTimeout = /طول کشید/.test(error?.message || "");
      const friendlyMessage = isTimeout
        ? error.message
        : "خطا در پردازش تصویر درخواست. لطفاً از وضوح و نور تصویر مطمئن شوید و دوباره تلاش کنید.";
      res.status(isTimeout ? 504 : 500).json({ error: friendlyMessage });
    } finally {
      fs.promises.unlink(tmpPath).catch(() => {});
    }
  });

  // --- State persistence: PostgreSQL when available (Railway), file storage as fallback ---
  const STATE_FILE_PATH = path.join(process.cwd(), "data-store.json");

  const DEFAULT_STATE = {
    requests: [],
    tgConfig: {
      botToken: "",
      chatId: "",
      enabled: true,
      useSimulation: true
    },
    simulatedMessages: [],
    consoleLogs: [],
    dailyReportSettings: {
      enabled: true,
      sendTime: "07:00",
      timezone: "Asia/Tehran",
      lastSentDate: ""
    },
    inventory: []
  };

  let pgPool: import("pg").Pool | null = null;

  if (process.env.DATABASE_URL) {
    try {
      const { Pool } = await import("pg");
      pgPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_URL.includes("railway") ? { rejectUnauthorized: false } : undefined,
      });
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS app_state (
          id INTEGER PRIMARY KEY DEFAULT 1,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      console.log("✅ Connected to PostgreSQL — using database for persistent storage.");
    } catch (error) {
      console.error("⚠️  Failed to connect to PostgreSQL, falling back to file storage:", error);
      pgPool = null;
    }
  } else {
    console.warn(
      "⚠️  DATABASE_URL is not set — using local file storage (data-store.json). This is NOT persistent across Railway redeploys unless a Volume is attached. Add a PostgreSQL database on Railway for reliable, concurrent-safe storage."
    );
  }

  async function loadState(): Promise<any> {
    if (pgPool) {
      try {
        const result = await pgPool.query("SELECT data FROM app_state WHERE id = 1");
        if (result.rows.length > 0) {
          return result.rows[0].data;
        }
        await pgPool.query("INSERT INTO app_state (id, data) VALUES (1, $1)", [DEFAULT_STATE]);
        return DEFAULT_STATE;
      } catch (error) {
        console.error("Error loading state from PostgreSQL:", error);
        return DEFAULT_STATE;
      }
    }

    try {
      if (fs.existsSync(STATE_FILE_PATH)) {
        const content = fs.readFileSync(STATE_FILE_PATH, "utf-8");
        return JSON.parse(content);
      }
    } catch (error) {
      console.error("Error loading state from file:", error);
    }
    return DEFAULT_STATE;
  }

  async function saveState(state: any): Promise<void> {
    if (pgPool) {
      try {
        await pgPool.query(
          `INSERT INTO app_state (id, data, updated_at) VALUES (1, $1, now())
           ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = now()`,
          [state]
        );
        return;
      } catch (error) {
        console.error("Error saving state to PostgreSQL:", error);
        return;
      }
    }

    try {
      fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(state, null, 2), "utf-8");
    } catch (error) {
      console.error("Error saving state to file:", error);
    }
  }

  // Comprehensive, beautiful stats report generator for a single requesting unit
  function generateUnitStatsReport(requests: any[], unitName: string): string {
    const unitRequests = requests.filter(req => (req.requestingUnit || '').trim().toLowerCase() === unitName.trim().toLowerCase());
    
    let totalItemsCount = 0;
    let fullyDeliveredCount = 0;
    let deficitItemsCount = 0;
    
    let deficitText = '';
    let deliveredText = '';
    
    unitRequests.forEach(req => {
      (req.items || []).forEach((item: any) => {
        totalItemsCount++;
        const deficit = item.requested - item.delivered;
        
        const priorityLabel = 
          req.priority === 'critical' ? '🔥 بحرانی (RIG DOWN)' :
          req.priority === 'high' ? '⚠️ فوری بالا' :
          '🔹 عادی';

        if (deficit > 0) {
          deficitItemsCount++;
          deficitText += `🔺 *${item.name}* (کد فنی: \`${item.partNumber || '-'}\`)\n`;
          deficitText += `   ▫️ سند: \`${req.reqNo}\` [${priorityLabel}]\n`;
          deficitText += `   ▫️ کسری: *${deficit}* از *${item.requested}* ${item.unit} (تحویل شده: ${item.delivered})\n`;
          deficitText += `   ▫️ انبار مبدأ: \`${req.warehouse}\`\n`;
          deficitText += `   ▫️ انبار مقصد: انبار دکل P21\n\n`;
        } else {
          fullyDeliveredCount++;
          deliveredText += `✅ *${item.name}* (کد فنی: \`${item.partNumber || '-'}\`)\n`;
          deliveredText += `   ▫️ سند: \`${req.reqNo}\` [تحویل کامل]\n`;
          deliveredText += `   ▫️ مقدار: *${item.requested}* ${item.unit}\n\n`;
        }
      });
    });

    const progress = totalItemsCount > 0 ? Math.round((fullyDeliveredCount / totalItemsCount) * 100) : 100;
    
    // Progress bar generator
    const totalBlocks = 10;
    const greenBlocks = Math.round((progress / 100) * totalBlocks);
    const whiteBlocks = totalBlocks - greenBlocks;
    const progressBar = '🟩'.repeat(greenBlocks) + '⬜'.repeat(whiteBlocks);

    let msg = `📊 *گزارش تفصیلی وضعیت تأمین کالای واحد:* **${unitName}**\n`;
    msg += `🏢 *شرکت خدمات حفاری استوان کیش (انبار دکل P21)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    msg += `📈 *خلاصه وضعیت تأمین این واحد:* \n`;
    msg += `✅ اقلام تحویل کامل شده: *${fullyDeliveredCount} قلم*\n`;
    msg += `⏳ اقلام دارای کسری (منتظر تأمین): *${deficitItemsCount} قلم*\n`;
    msg += `🔄 مجموع کل اقلام درخواستی: *${totalItemsCount} قلم*\n`;
    msg += `📊 درصد پیشرفت تحویل: **${progress}%**\n`;
    msg += `\`${progressBar}\`\n\n`;

    msg += `──────────────────\n`;
    msg += `⚠️ *لیست کالاهای دارای کسری (تأمین‌نشده):*\n\n`;
    if (deficitItemsCount === 0) {
      msg += `✨ *تبریک! هیچ کسری فعالی برای این واحد وجود ندارد و کلیه اقلام صد درصد تحویل شده‌اند.* 🟢\n\n`;
    } else {
      msg += deficitText;
    }

    msg += `──────────────────\n`;
    msg += `✅ *لیست کالاهای تحویل کامل شده:*\n\n`;
    if (fullyDeliveredCount === 0) {
      msg += `▫️ تا این لحظه هیچ کالایی به طور کامل تحویل نشده است.\n\n`;
    } else {
      msg += deliveredText;
    }

    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `⏱️ _استعلام آنلاین پایش انبار - ساعت ${nowTime}_`;
    
    return msg;
  }

  // Generate Telegram Inline Keyboard markup representing all unique requesting units
  function getInlineKeyboardForUnits(requests: any[]): any {
    const uniqueUnits = Array.from(new Set(requests.map(req => (req.requestingUnit || '').trim()).filter(Boolean)));
    
    const keyboard: any[] = [];
    
    // Create rows of 2 buttons each for visual elegance
    for (let i = 0; i < uniqueUnits.length; i += 2) {
      const row = [];
      row.push({
        text: `🏢 واحد ${uniqueUnits[i]}`,
        callback_data: `unit_stats:${uniqueUnits[i]}`
      });
      if (i + 1 < uniqueUnits.length) {
        row.push({
          text: `🏢 واحد ${uniqueUnits[i+1]}`,
          callback_data: `unit_stats:${uniqueUnits[i+1]}`
        });
      }
      keyboard.push(row);
    }

    // Add a final button for global/overall stats
    keyboard.push([{
      text: "📊 دریافت کل کسری‌های انبار",
      callback_data: "global_deficit_report"
    }]);

    return { inline_keyboard: keyboard };
  }

  // Generate Telegram Reply Keyboard (bottom-fixed layout) representing all unique requesting units
  function getReplyKeyboardForUnits(requests: any[]): any {
    const uniqueUnits = Array.from(new Set(requests.map(req => (req.requestingUnit || '').trim()).filter(Boolean)));
    
    const keyboard: any[] = [];
    
    // Create rows of 2 buttons each for visual elegance
    for (let i = 0; i < uniqueUnits.length; i += 2) {
      const row = [];
      row.push({
        text: `🏢 واحد ${uniqueUnits[i]}`
      });
      if (i + 1 < uniqueUnits.length) {
        row.push({
          text: `🏢 واحد ${uniqueUnits[i+1]}`
        });
      }
      keyboard.push(row);
    }

    // Add a final button for global/overall stats
    keyboard.push([{
      text: "📊 دریافت کل کسری‌های انبار"
    }]);

    return { 
      keyboard: keyboard,
      resize_keyboard: true,
      one_time_keyboard: false
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // New interactive drill-down flow: unit → category (تامین‌شده/ناقص/تامین‌نشده)
  // → list of request numbers → full detail of a single request (with PO no.).
  // Telegram callback_data is capped at 64 bytes, and unit names / reqNo values
  // are free Persian text of unpredictable length, so we never embed the raw
  // text in callback_data. Instead we use a short deterministic hash and
  // resolve it back against the live requests list when the button is pressed.
  // ─────────────────────────────────────────────────────────────────────────

  function shortHash(value: string): string {
    return crypto.createHash("md5").update(String(value || ""), "utf-8").digest("hex").slice(0, 8);
  }

  function resolveUnitByHash(requests: any[], hash: string): string | null {
    const units = Array.from(new Set(requests.map((r) => (r.requestingUnit || "").trim()).filter(Boolean)));
    return units.find((u) => shortHash(u) === hash) || null;
  }

  function resolveReqNoByHash(requests: any[], hash: string): string | null {
    const reqNos = Array.from(new Set(requests.map((r) => r.reqNo).filter(Boolean)));
    return reqNos.find((r) => shortHash(r) === hash) || null;
  }

  function getStatusMeta(status: string): { label: string; emoji: string } {
    if (status === "completed") return { label: "تامین‌شده (تحویل کامل)", emoji: "✅" };
    if (status === "partial") return { label: "ناقص (دارای کسری)", emoji: "🟡" };
    return { label: "تامین‌نشده", emoji: "🔴" };
  }

  // Step 1: unit selected → ask which category of requests to view
  function buildCategoryMenu(unitName: string): { text: string; reply_markup: any } {
    const token = shortHash(unitName);
    const text =
      `🏢 *واحد درخواست‌کننده:* «${unitName}»\n` +
      `━━━━━━━━━━━━━━━━━━━━\n\n` +
      `❓ *کدام دسته از درخواست‌های این واحد را می‌خواهید مشاهده کنید؟*\n\n` +
      `✅ *تامین‌شده* — کالا به‌طور کامل تحویل شده است\n` +
      `🟡 *ناقص* — بخشی از کالا تحویل شده و کسری باقی مانده است\n` +
      `🔴 *تامین‌نشده* — هنوز هیچ کالایی تحویل نشده است\n\n` +
      `👇 یکی از گزینه‌های زیر را انتخاب کنید:`;

    return {
      text,
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ درخواست‌های تامین‌شده", callback_data: `cat:${token}:completed` }],
          [{ text: "🟡 درخواست‌های ناقص (کسری‌دار)", callback_data: `cat:${token}:partial` }],
          [{ text: "🔴 درخواست‌های تامین‌نشده", callback_data: `cat:${token}:pending` }],
        ],
      },
    };
  }

  // Step 2: category selected → list every matching request number as its own button
  function buildReqNoList(unitName: string, status: string, requests: any[]): { text: string; reply_markup: any } {
    const meta = getStatusMeta(status);
    const matching = requests.filter(
      (r) => (r.requestingUnit || "").trim().toLowerCase() === unitName.trim().toLowerCase() && r.status === status
    );
    const uniqueReqNos = Array.from(new Set(matching.map((r) => r.reqNo).filter(Boolean)));
    const unitToken = shortHash(unitName);

    let text = `${meta.emoji} *درخواست‌های ${meta.label}*\n`;
    text += `🏢 *واحد:* «${unitName}»\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    if (uniqueReqNos.length === 0) {
      text += `📭 *در حال حاضر هیچ درخواستی در این دسته برای این واحد ثبت نشده است.*\n`;
    } else {
      text += `📊 *تعداد اسناد یافت‌شده:* ${uniqueReqNos.length} سند\n\n`;
      text += `──────────────────\n`;
      uniqueReqNos.forEach((reqNo, idx) => {
        const recs = matching.filter((r) => r.reqNo === reqNo);
        const first = recs[0];
        const priorityLabel =
          first.priority === "critical" ? "🔥 بحرانی" : first.priority === "high" ? "⚠️ فوری" : "🔹 عادی";
        const itemCount = recs.reduce((sum: number, r: any) => sum + (r.items?.length || 0), 0);

        text += `${idx + 1}. 📄 سند \`${reqNo}\`${first.poNo ? `  |  🧾 PO: \`${first.poNo}\`` : ""}\n`;
        text += `    📅 ${first.date || "-"}   •   ${priorityLabel}   •   📦 ${itemCount} قلم\n\n`;
      });
      text += `──────────────────\n`;
      text += `👇 برای مشاهده جزئیات کامل هر درخواست (به‌همراه شماره خرید)، روی شماره سند مربوطه ضربه بزنید:`;
    }

    const rows: any[] = [];
    for (let i = 0; i < uniqueReqNos.length; i += 2) {
      const row: any[] = [];
      row.push({
        text: `📄 ${uniqueReqNos[i]}`,
        callback_data: `reqdetail:${unitToken}:${status}:${shortHash(uniqueReqNos[i])}`,
      });
      if (i + 1 < uniqueReqNos.length) {
        row.push({
          text: `📄 ${uniqueReqNos[i + 1]}`,
          callback_data: `reqdetail:${unitToken}:${status}:${shortHash(uniqueReqNos[i + 1])}`,
        });
      }
      rows.push(row);
    }
    rows.push([{ text: "🔙 بازگشت به انتخاب دسته", callback_data: `ucat:${unitToken}` }]);

    return { text, reply_markup: { inline_keyboard: rows } };
  }

  // Step 3: request number selected → full detail (PO number + every item), separated
  // section-by-section if more than one record shares the same request number.
  function buildRequestDetail(
    reqNo: string,
    requests: any[],
    unitHash: string,
    status: string
  ): { text: string; reply_markup: any } {
    const matches = requests.filter((r) => r.reqNo === reqNo);

    let text = `📄 *گزارش کامل درخواست شماره* \`${reqNo}\`\n`;
    text += `🏢 *شرکت خدمات حفاری استوان کیش (انبار دکل P21)*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    if (matches.length === 0) {
      text += `❌ اطلاعاتی برای این سند یافت نشد (ممکن است حذف یا ویرایش شده باشد).`;
    } else {
      matches.forEach((r, idx) => {
        const meta = getStatusMeta(r.status);
        const priorityLabel =
          r.priority === "critical"
            ? "🔥 *بحرانی (RIG DOWN)*"
            : r.priority === "high"
            ? "⚠️ *فوری بالا*"
            : "🔹 عادی";

        if (matches.length > 1) {
          text += `┌──────────────────┐\n`;
          text += `📑 *بخش ${idx + 1} از ${matches.length} این سند*\n`;
          text += `└──────────────────┘\n`;
        }

        text += r.poNo
          ? `🧾 *شماره سفارش خرید (PO):* \`${r.poNo}\`\n`
          : `🧾 *شماره سفارش خرید (PO):* _ثبت نشده_\n`;
        text += `📅 *تاریخ ثبت:* ${r.date || "-"}\n`;
        text += `🏢 *واحد درخواست‌کننده:* ${r.requestingUnit || "-"}\n`;
        if (r.seniorSupervisor) text += `👤 *درخواست‌کننده / ارشد مربوطه:* ${r.seniorSupervisor}\n`;
        text += `📍 *انبار مبدأ:* \`${r.warehouse || "-"}\`\n`;
        text += `🏁 *انبار مقصد:* انبار دکل P21\n`;
        text += `🚨 *اولویت:* ${priorityLabel}\n`;
        text += `🚦 *وضعیت تامین:* ${meta.emoji} *${meta.label}*\n\n`;

        text += `📦 *لیست اقلام (${(r.items || []).length} قلم):*\n`;
        text += `──────────────────\n`;
        (r.items || []).forEach((item: any, i: number) => {
          const deficit = (item.requested || 0) - (item.delivered || 0);
          const itemEmoji = deficit <= 0 ? "✅" : item.delivered === 0 ? "🔴" : "🟡";
          const partInfo = item.partNumber ? `\`${item.partNumber}\`` : "—";
          text += `${i + 1}. ${itemEmoji} *${item.name}*\n`;
          text += `     ▫️ کد فنی: ${partInfo}\n`;
          text += `     ▫️ درخواستی: *${item.requested}* ${item.unit}\n`;
          text += `     ▫️ تحویل‌شده: *${item.delivered}* ${item.unit}\n`;
          if (deficit > 0) {
            text += `     ▫️ کسری: *${deficit}* ${item.unit}\n`;
          }
          text += `\n`;
        });

        if (r.notes) {
          text += `📝 *توضیحات:* _${r.notes}_\n\n`;
        }

        if (idx < matches.length - 1) {
          text += `═══════════════════\n\n`;
        }
      });
    }

    const nowTime = new Date().toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `⏱️ _استعلام آنلاین پایش انبار - ساعت ${nowTime}_`;

    return {
      text,
      reply_markup: {
        inline_keyboard: [[{ text: "🔙 بازگشت به لیست اسناد", callback_data: `cat:${unitHash}:${status}` }]],
      },
    };
  }

  // Single entry point used by both the real Telegram webhook and the in-app
  // simulator, so the two stay perfectly in sync.
  function dispatchTelegramCallback(
    callbackData: string,
    requests: any[],
    dailyReportSettings: any
  ): { text: string; reply_markup: any } | null {
    if (callbackData.startsWith("unit_menu:") || callbackData.startsWith("unit_stats:")) {
      const unitName = callbackData.startsWith("unit_menu:")
        ? callbackData.slice("unit_menu:".length)
        : callbackData.slice("unit_stats:".length);
      return buildCategoryMenu(unitName);
    }
    if (callbackData.startsWith("ucat:")) {
      const hash = callbackData.slice("ucat:".length);
      const unitName = resolveUnitByHash(requests, hash);
      if (!unitName) return { text: "⚠️ این واحد دیگر در سیستم یافت نشد.", reply_markup: getReplyKeyboardForUnits(requests) };
      return buildCategoryMenu(unitName);
    }
    if (callbackData.startsWith("cat:")) {
      const [, unitHash, status] = callbackData.split(":");
      const unitName = resolveUnitByHash(requests, unitHash);
      if (!unitName) return { text: "⚠️ این واحد دیگر در سیستم یافت نشد.", reply_markup: getReplyKeyboardForUnits(requests) };
      return buildReqNoList(unitName, status, requests);
    }
    if (callbackData.startsWith("reqdetail:")) {
      const [, unitHash, status, reqHash] = callbackData.split(":");
      const reqNo = resolveReqNoByHash(requests, reqHash);
      if (!reqNo) return { text: "⚠️ این سند دیگر در سیستم یافت نشد.", reply_markup: getReplyKeyboardForUnits(requests) };
      return buildRequestDetail(reqNo, requests, unitHash, status);
    }
    if (callbackData === "global_deficit_report") {
      return {
        text: generateDailyReportText(requests, dailyReportSettings?.timezone || "Asia/Tehran"),
        reply_markup: getReplyKeyboardForUnits(requests),
      };
    }
    return null;
  }

  // Formatting function for daily report
  function generateDailyReportText(requests: any[], timezone: string): string {
    const now = new Date();
    const dateStr = now.toLocaleDateString('fa-IR', {
      timeZone: timezone,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const timeStr = now.toLocaleTimeString('fa-IR', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit'
    });

    const pendingItemsByUnit: Record<string, any[]> = {};
    let totalDeficitLines = 0;
    let activeDeficitUnits = new Set<string>();
    let criticalSndCount = 0;

    requests.forEach(req => {
      // Find items with deficit (requested > delivered)
      const deficitItems = (req.items || []).filter((item: any) => item.requested - item.delivered > 0);
      if (deficitItems.length > 0) {
        const unitName = req.requestingUnit?.trim() || "عملیات عمومی و پشتیبانی";
        activeDeficitUnits.add(unitName);
        if (req.priority === 'critical') {
          criticalSndCount++;
        }

        deficitItems.forEach((item: any) => {
          totalDeficitLines++;
          if (!pendingItemsByUnit[unitName]) {
            pendingItemsByUnit[unitName] = [];
          }
          pendingItemsByUnit[unitName].push({
            itemName: item.name,
            partNo: item.partNumber || '-',
            requested: item.requested,
            delivered: item.delivered,
            deficit: item.requested - item.delivered,
            unit: item.unit,
            reqNo: req.reqNo,
            priority: req.priority,
            warehouse: req.warehouse
          });
        });
      }
    });

    let msg = `🌅 *گزارش روزانه اقلام تأمین‌نشده و کسری انبار*\n`;
    msg += `📅 *تاریخ:* \`${dateStr}\`\n`;
    msg += `⏱️ *ساعت:* \`${timeStr}\`\n`;
    msg += `🏢 *شرکت خدمات حفاری استوان کیش (انبار دکل P21)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    const units = Object.keys(pendingItemsByUnit);
    if (units.length === 0) {
      msg += `✨ *تبریک! هیچ کسری کالا یا اقلام تأمین‌نشده‌ای در سیستم وجود ندارد و تمامی درخواست‌ها با موفقیت تحویل کامل شده‌اند.* 🟢\n\n`;
    } else {
      msg += `⚠️ *لیست کالاهای منتظر تأمین به تفکیک واحدهای متقاضی:* \n\n`;
      
      units.forEach(unit => {
        const unitEmoji = 
          unit.includes('حفاری') ? '⚙️' :
          unit.includes('فنی') ? '⚡' :
          unit.includes('لجستیک') || unit.includes('تدارکات') ? '📦' :
          unit.includes('ترابری') ? '🚚' :
          '🔹';
          
        msg += `${unitEmoji} *واحد ${unit}:*\n`;
        msg += `──────────────────\n`;
        
        pendingItemsByUnit[unit].forEach(item => {
          const priorityLabel = 
            item.priority === 'critical' ? '🔥 بحرانی (RIG DOWN!)' :
            item.priority === 'high' ? '⚠️ فوری بالا' :
            '🔹 عادی';
            
          msg += `  📦 *${item.itemName}*\n`;
          msg += `  ▫️ کد فنی: \`${item.partNo}\`\n`;
          msg += `  ▫️ سند: \`${item.reqNo}\` (${priorityLabel})\n`;
          msg += `  ▫️ انبار مبدأ: \`${item.warehouse}\`\n`;
          msg += `  ▫️ مقدار کسری: *${item.deficit}* از *${item.requested}* ${item.unit} (تحویل شده: ${item.delivered})\n\n`;
        });
      });
    }

    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📊 *خلاصه وضعیت کسری‌های فعال:* \n`;
    msg += `🔹 کل ردیف‌های دارای کسری: *${totalDeficitLines} کالا*\n`;
    msg += `🔸 تعداد واحدهای درگیر کسری: *${activeDeficitUnits.size} واحد*\n`;
    msg += `🔥 اسناد بحرانی فعال (RIG DOWN): *${criticalSndCount} سند*\n\n`;
    msg += `⏱️ _سیستم پایش خودکار لجستیک انبار دکل P21 - استوان کیش_`;

    return msg;
  }

  // Dispatch daily report function
  async function sendDailyReport(state: any, dateStr: string) {
    const formattedMessage = generateDailyReportText(state.requests || [], state.dailyReportSettings?.timezone || "Asia/Tehran");
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const replyMarkup = getReplyKeyboardForUnits(state.requests || []);

    if (state.tgConfig?.useSimulation) {
      const newMsg = {
        id: `sim-daily-${Date.now()}`,
        sender: "bot",
        text: `🌅 *ارسال خودکار گزارش روزانه (ساعت ۷ صبح)*\n\n${formattedMessage}`,
        time: nowTime
      };
      state.simulatedMessages = [...(state.simulatedMessages || []), newMsg];
      state.consoleLogs = [
        `[${nowTime}] SUCCESS: Automatic daily 7:00 AM report simulated successfully.`,
        ...(state.consoleLogs || [])
      ];
    } else if (state.tgConfig?.enabled && state.tgConfig?.botToken && state.tgConfig?.chatId) {
      try {
        const url = `https://api.telegram.org/bot${state.tgConfig.botToken}/sendMessage`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: state.tgConfig.chatId,
            text: formattedMessage,
            parse_mode: 'Markdown',
            reply_markup: replyMarkup
          })
        });
        const data = await response.json();
        if (response.ok && data.ok) {
          state.consoleLogs = [
            `[${nowTime}] SUCCESS: Real Telegram daily 7:00 AM report dispatched with bottom-fixed menu keyboard.`,
            ...(state.consoleLogs || [])
          ];
          state.simulatedMessages = [...(state.simulatedMessages || []), {
            id: `real-daily-${Date.now()}`,
            sender: "bot",
            text: `✅ ارسال واقعی موفقیت‌آمیز گزارش ۷ صبح روزانه:\n\n${formattedMessage}`,
            time: nowTime
          }];
        } else {
          throw new Error(data.description || 'unknown');
        }
      } catch (err: any) {
        state.consoleLogs = [
          `[${nowTime}] ERROR: Daily report automatic send failed: ${err.message || err}`,
          ...(state.consoleLogs || [])
        ];
      }
    }

    state.dailyReportSettings.lastSentDate = dateStr;
    await saveState(state);
  }

  // Active Scheduler Interval (running every 30 seconds)
  setInterval(async () => {
    try {
      const state = await loadState();
      if (!state.dailyReportSettings || !state.dailyReportSettings.enabled) return;
      if (!state.tgConfig || !state.tgConfig.enabled) return;

      const timezone = state.dailyReportSettings.timezone || "Asia/Tehran";
      const now = new Date();
      
      const formatterStr = now.toLocaleString("en-US", {
        timeZone: timezone,
        hour: "numeric",
        minute: "numeric",
        hour12: false
      });
      
      const [currentHourStr, currentMinuteStr] = formatterStr.split(":");
      const currentHour = parseInt(currentHourStr, 10);
      const currentMinute = parseInt(currentMinuteStr, 10);

      const [targetHourStr, targetMinuteStr] = (state.dailyReportSettings.sendTime || "07:00").split(":");
      const targetHour = parseInt(targetHourStr, 10);
      const targetMinute = parseInt(targetMinuteStr, 10);

      if (currentHour === targetHour && currentMinute === targetMinute) {
        const currentDateStr = now.toLocaleDateString("en-US", { timeZone: timezone });
        if (state.dailyReportSettings.lastSentDate !== currentDateStr) {
          await sendDailyReport(state, currentDateStr);
        }
      }
    } catch (error) {
      console.error("Daily report scheduler execution failed:", error);
    }
  }, 30000);

  // Endpoint 1: Retrieve synced full stack state
  app.get("/api/state", async (req, res) => {
    const state = await loadState();
    res.json(state);
  });

  // Inventory catalog: persisted server-side so it survives refreshes, different
  // browsers/devices, and Railway redeploys — until the user explicitly clears it.
  app.get("/api/inventory", async (req, res) => {
    const state = await loadState();
    res.json({ inventory: state.inventory || [] });
  });

  app.post("/api/inventory", async (req, res) => {
    const { inventory } = req.body;
    if (!Array.isArray(inventory)) {
      return res.status(400).json({ error: "فرمت بانک اطلاعاتی قطعات نامعتبر است." });
    }
    const state = await loadState();
    state.inventory = inventory;
    await saveState(state);
    res.json({ success: true });
  });

  // --- Admin-only gate for the smart inventory analysis feature ---
  // The app doesn't have full multi-user login yet, so this uses a separate
  // ADMIN_PASSWORD (distinct from the site-wide APP_PASSWORD) and issues a
  // short-lived signed token instead of ever storing the password client-side.
  function signAdminToken(): string {
    const payload = JSON.stringify({ exp: Date.now() + 30 * 60 * 1000 });
    const payloadB64 = Buffer.from(payload, "utf-8").toString("base64");
    const sig = crypto.createHmac("sha256", process.env.ADMIN_PASSWORD || "").update(payloadB64).digest("hex");
    return `${payloadB64}.${sig}`;
  }
  function verifyAdminToken(token: string | undefined): boolean {
    if (!token || !process.env.ADMIN_PASSWORD) return false;
    const [payloadB64, sig] = token.split(".");
    if (!payloadB64 || !sig) return false;
    const expectedSig = crypto.createHmac("sha256", process.env.ADMIN_PASSWORD).update(payloadB64).digest("hex");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    try {
      const payload = JSON.parse(Buffer.from(payloadB64, "base64").toString("utf-8"));
      return payload.exp > Date.now();
    } catch {
      return false;
    }
  }

  app.post("/api/admin/verify", async (req, res) => {
    const { password } = req.body || {};
    if (!process.env.ADMIN_PASSWORD) {
      return res.status(500).json({ error: "رمز مدیر (ADMIN_PASSWORD) روی سرور تنظیم نشده است." });
    }
    const a = Buffer.from(String(password || ""));
    const b = Buffer.from(process.env.ADMIN_PASSWORD);
    const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!isMatch) {
      return res.status(401).json({ error: "رمز مدیر اشتباه است." });
    }
    res.json({ success: true, token: signAdminToken() });
  });

  // Analyze inventory consumption patterns (from request history) and classify each
  // item's usage level, restock need, and likely rig section.
  // Note: this app doesn't track live stock-on-hand quantities — only request history —
  // so "needs restock" here is a frequency/recency-based recommendation, not a live count.
  //
  // This classification is done with plain deterministic rules, not an AI call —
  // it's pure math over data we already have (occurrences, totalRequested, currentQuantity)
  // plus a keyword lookup for rig section, so it's instant and can't fail due to an
  // overloaded/unavailable external model or a proxy timeout.

  // Keyword → rig section lookup (checked in order; first match wins).
  const RIG_SECTION_RULES: { section: string; keywords: string[] }[] = [
    {
      section: "کنترل فشار و BOP",
      keywords: ["bop", "blowout", "رم ", "annular", "choke", "کیل لاین", "kill line", "chokeline",
        "سرچاهی", "wellhead", "کنترل فشار", "hcr", "شیر ایمنی", "gate valve فشار قوی"]
    },
    {
      section: "سیستم بالابر (Drawworks)",
      keywords: ["drawworks", "بالابر", "wire rope", "سیم بکسل", "traveling block", "قرقره متحرک",
        "crown block", "قرقره ثابت", "هوک", "hook", "الواتور", "elevator", "بلوک"]
    },
    {
      section: "تجهیزات دوار (Top Drive/Rotary Table)",
      keywords: ["top drive", "تاپ درایو", "rotary table", "میز دوار", "kelly bushing", "master bushing",
        "سوییل", "swivel", "kelly", "کلی"]
    },
    {
      section: "لوله جداری و سیمانکاری",
      keywords: ["casing", "لوله جداری", "cement", "سیمانکاری", "float shoe", "شو سیمان", "centralizer",
        "سانترالایزر", "liner", "لاینر"]
    },
    {
      section: "سیستم گردش گل حفاری",
      keywords: ["گل حفاری", "mud pump", "پمپ گل", "shale shaker", "شیکر", "desander", "desilter",
        "mud", "hopper", "هاپر گل", "مخزن گل"]
    },
    {
      section: "رشته حفاری و لوله‌ها",
      keywords: ["drill pipe", "لوله حفاری", "drill collar", "حفار کالر", "tool joint", "توول جوینت",
        "drillstring", "رشته حفاری", "crossover", "کراس اور", "sub ", "ساب حفاری", "استبیلایزر", "stabilizer",
        "bit", "مته حفاری"]
    },
    {
      section: "برق و ژنراتور",
      keywords: ["ژنراتور", "generator", "کابل برق", "electrical cable", "باتری", "battery", "ترانسفورماتور",
        "transformer", "فیوز", "fuse", "برق", "مولد"]
    },
    {
      section: "ایمنی و HSE",
      keywords: ["safety", "ایمنی", "hse", "کپسول آتش نشانی", "fire extinguisher", "دستکش", "glove",
        "کلاه ایمنی", "helmet", "ماسک", "mask", "عینک ایمنی", "goggles", "جلیقه", "vest", "کمربند ایمنی",
        "harness"]
    }
  ];

  function detectRigSection(name: string, techSpec: string): string {
    const haystack = `${name} ${techSpec}`.toLowerCase();
    for (const rule of RIG_SECTION_RULES) {
      if (rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
        return rule.section;
      }
    }
    return "عمومی/پشتیبانی";
  }

  // The six standard work units used across the rig. Every item is tagged with
  // one of these based on which unit's requests most often included it; if the
  // item has no request history, it falls back to a keyword guess from its name.
  const WORK_UNITS = ["عملیات", "مکانیک", "برق", "سیالات", "سازندگی", "پشتیبانی"] as const;
  type WorkUnit = typeof WORK_UNITS[number];

  // Maps the free-text "requestingUnit" extracted from a paper request form
  // (e.g. "عملیات حفاری", "مکانیک ثابت و متحرک", "تدارکات و انبار") onto one
  // of the six standard units above.
  function normalizeWorkUnit(raw: string): WorkUnit | null {
    const text = (raw || "").toLowerCase();
    if (!text.trim()) return null;
    if (/سیال|mud|گل حفاری|drilling fluid/.test(text)) return "سیالات";
    if (/برق|الکتریک|electrical|instrument|ابزار دقیق/.test(text)) return "برق";
    if (/مکانیک|mechanic/.test(text)) return "مکانیک";
    if (/سازندگی|تکمیل|completion|casing|سیمانکاری|cement/.test(text)) return "سازندگی";
    if (/عملیات|حفاری|rig operation|drilling operation/.test(text)) return "عملیات";
    if (/پشتیبانی|تدارکات|انبار|support|logistics|خدمات فنی/.test(text)) return "پشتیبانی";
    return null;
  }

  // Fallback when an item has no request history to learn a unit from — guessed
  // from the item's own name/spec, same keyword-matching approach as rig section.
  const WORK_UNIT_ITEM_RULES: { unit: WorkUnit; keywords: string[] }[] = [
    { unit: "سیالات", keywords: ["گل حفاری", "mud", "shale shaker", "شیکر", "desander", "desilter", "بنتونیت", "باریت", "پلیمر گل"] },
    { unit: "برق", keywords: ["ژنراتور", "generator", "کابل برق", "باتری", "battery", "ترانسفورماتور", "فیوز", "fuse", "برق"] },
    { unit: "مکانیک", keywords: ["پمپ", "pump", "یاتاقان", "bearing", "گیربکس", "gearbox", "موتور دیزل", "engine", "وینچ", "winch", "زنجیر", "chain", "شیر مکانیکی", "valve"] },
    { unit: "سازندگی", keywords: ["casing", "لوله جداری", "cement", "سیمانکاری", "centralizer", "سانترالایزر", "liner", "لاینر"] },
    { unit: "عملیات", keywords: ["drill pipe", "لوله حفاری", "drill collar", "kelly", "top drive", "rotary table", "bop", "drawworks", "بالابر", "رشته حفاری", "مته حفاری", "bit"] }
  ];

  function detectWorkUnitFromItem(name: string, techSpec: string): WorkUnit {
    const haystack = `${name} ${techSpec}`.toLowerCase();
    for (const rule of WORK_UNIT_ITEM_RULES) {
      if (rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) return rule.unit;
    }
    return "پشتیبانی";
  }

  interface ConsumptionStat {
    code: string;
    name: string;
    unit: string;
    techSpec: string;
    currentQuantity: number | null;
    totalRequested: number;
    occurrences: number;
    lastDate: string;
    workUnit: WorkUnit;
  }

  function classifyInventory(stats: ConsumptionStat[]) {
    const withHistory = stats.filter((s) => s.occurrences > 0);
    // Rank by a combined frequency+volume score, then split into thirds.
    const ranked = [...withHistory].sort((a, b) => {
      const scoreA = a.occurrences * 2 + a.totalRequested;
      const scoreB = b.occurrences * 2 + b.totalRequested;
      return scoreB - scoreA;
    });
    const highCutoff = Math.ceil(ranked.length / 3);
    const mediumCutoff = Math.ceil((ranked.length * 2) / 3);
    const usageRank = new Map<string, "پرمصرف" | "متوسط" | "کم‌مصرف">();
    ranked.forEach((item, idx) => {
      const level = idx < highCutoff ? "پرمصرف" : idx < mediumCutoff ? "متوسط" : "کم‌مصرف";
      usageRank.set(item.code || item.name, level);
    });

    return stats.map((s) => {
      const key = s.code || s.name;
      const usageLevel = s.occurrences > 0 ? (usageRank.get(key) || "کم‌مصرف") : "کم‌مصرف";
      const avgPerOccurrence = s.occurrences > 0 ? s.totalRequested / s.occurrences : 0;

      let needsRestock: boolean;
      let reason: string;

      if (s.occurrences === 0) {
        needsRestock = typeof s.currentQuantity === "number" && s.currentQuantity <= 0;
        reason = needsRestock
          ? "این قلم در تاریخچه درخواست‌ها یافت نشد، اما موجودی ثبت‌شده صفر یا کمتر است."
          : "این قلم در تاریخچه درخواست‌ها یافت نشد؛ داده کافی برای تحلیل مصرف موجود نیست.";
      } else if (typeof s.currentQuantity === "number") {
        needsRestock = s.currentQuantity <= 0 || s.currentQuantity <= avgPerOccurrence;
        reason = needsRestock
          ? `موجودی فعلی (${s.currentQuantity} ${s.unit || ""}) نسبت به میانگین مصرف هر درخواست (${avgPerOccurrence.toFixed(1)} ${s.unit || ""}) کم است — تحلیل بر اساس موجودی واقعی انبار.`
          : `موجودی فعلی (${s.currentQuantity} ${s.unit || ""}) نسبت به الگوی مصرف کافی به نظر می‌رسد — تحلیل بر اساس موجودی واقعی انبار.`;
      } else {
        needsRestock = usageLevel === "پرمصرف";
        reason = needsRestock
          ? `این قلم ${s.occurrences} بار درخواست شده و در دسته پرمصرف قرار دارد — تحلیل بر اساس الگوی مصرف تخمین زده شده است (موجودی واقعی ثبت نشده).`
          : `سابقه مصرف این قلم نسبت به سایر اقلام محدودتر است — تحلیل بر اساس الگوی مصرف تخمین زده شده است (موجودی واقعی ثبت نشده).`;
      }

      return {
        ...s,
        usageLevel,
        needsRestock,
        reason,
        rigSection: detectRigSection(s.name, s.techSpec)
      };
    });
  }

  app.post("/api/analyze-inventory", async (req, res) => {
    if (!verifyAdminToken(req.headers["x-admin-token"] as string | undefined)) {
      return res.status(403).json({ error: "دسترسی غیرمجاز — این قابلیت فقط برای مدیر است." });
    }
    try {
      const state = await loadState();
      const inventory: any[] = state.inventory || [];
      const requests: any[] = state.requests || [];

      if (inventory.length === 0) {
        return res.status(400).json({ error: "بانک اطلاعاتی قطعات خالی است. ابتدا فایل اکسل کاتالوگ را بارگذاری کنید." });
      }

      // Build consumption stats per inventory item by matching against request history.
      // No item cap needed — this is now pure local computation, not an AI call.
      const stats: ConsumptionStat[] = inventory.map((invItem: any) => {
        let totalRequested = 0;
        let occurrences = 0;
        let lastDate = "";
        const unitVotes = new Map<WorkUnit, number>();

        requests.forEach((r: any) => {
          (r.items || []).forEach((it: any) => {
            const codeMatch = invItem.code && it.partNumber && it.partNumber.trim() === invItem.code.trim();
            const nameMatch = it.name && invItem.name && (
              it.name.trim() === invItem.name.trim() ||
              it.name.includes(invItem.name) || invItem.name.includes(it.name)
            );
            if (codeMatch || nameMatch) {
              totalRequested += Number(it.requested) || 0;
              occurrences += 1;
              if (r.date && r.date > lastDate) lastDate = r.date;
              const unit = normalizeWorkUnit(r.requestingUnit || "");
              if (unit) unitVotes.set(unit, (unitVotes.get(unit) || 0) + 1);
            }
          });
        });

        // Dominant unit = the one that requested this item most often; falls back
        // to a keyword guess from the item's own name/spec if there's no history.
        let workUnit: WorkUnit | null = null;
        let topVotes = 0;
        unitVotes.forEach((count, unit) => {
          if (count > topVotes) {
            topVotes = count;
            workUnit = unit;
          }
        });

        return {
          code: invItem.code,
          name: invItem.name,
          unit: invItem.unit,
          techSpec: invItem.techSpec || "",
          currentQuantity: typeof invItem.quantity === "number" ? invItem.quantity : null,
          totalRequested,
          occurrences,
          lastDate,
          workUnit: workUnit || detectWorkUnitFromItem(invItem.name, invItem.techSpec || "")
        };
      });

      const classified = classifyInventory(stats);

      // Only items that actually need restocking are relevant to the user; and
      // among those, zero-quantity items get reported separately from
      // low-but-nonzero ones so they stand out clearly.
      const needsRestockItems = classified.filter((s) => s.needsRestock);
      const zeroStock = needsRestockItems.filter((s) => s.currentQuantity === 0);
      const lowStock = needsRestockItems.filter((s) => s.currentQuantity !== 0);

      res.json({
        results: lowStock,
        zeroStock,
        summary: {
          totalAnalyzed: classified.length,
          needsRestockCount: needsRestockItems.length,
          zeroStockCount: zeroStock.length
        }
      });
    } catch (error: any) {
      console.error("Inventory analysis error:", error);
      res.status(500).json({ error: error.message || "خطا در تحلیل هوشمند موجودی." });
    }
  });


  // Endpoint 2: Synchronize and persist state from client
  app.post("/api/state", async (req, res) => {
    const { requests, tgConfig, simulatedMessages, consoleLogs, dailyReportSettings } = req.body;

    // Basic shape validation to avoid corrupting the data file with malformed input
    if (requests !== undefined && !Array.isArray(requests)) {
      return res.status(400).json({ error: "فرمت درخواست‌ها نامعتبر است." });
    }
    if (tgConfig !== undefined && typeof tgConfig !== "object") {
      return res.status(400).json({ error: "فرمت تنظیمات تلگرام نامعتبر است." });
    }
    if (simulatedMessages !== undefined && !Array.isArray(simulatedMessages)) {
      return res.status(400).json({ error: "فرمت پیام‌های شبیه‌سازی‌شده نامعتبر است." });
    }
    if (consoleLogs !== undefined && !Array.isArray(consoleLogs)) {
      return res.status(400).json({ error: "فرمت لاگ‌ها نامعتبر است." });
    }
    if (dailyReportSettings !== undefined && typeof dailyReportSettings !== "object") {
      return res.status(400).json({ error: "فرمت تنظیمات گزارش روزانه نامعتبر است." });
    }

    const currentState = await loadState();

    const newState = {
      requests: requests !== undefined ? requests : currentState.requests,
      tgConfig: tgConfig !== undefined ? tgConfig : currentState.tgConfig,
      simulatedMessages: simulatedMessages !== undefined ? simulatedMessages : currentState.simulatedMessages,
      consoleLogs: consoleLogs !== undefined ? consoleLogs : currentState.consoleLogs,
      dailyReportSettings: dailyReportSettings !== undefined ? dailyReportSettings : currentState.dailyReportSettings,
      inventory: currentState.inventory || []
    };

    await saveState(newState);
    res.json({ success: true });
  });

  // Endpoint 3: Instantly trigger daily report send (instant test)
  app.post("/api/send-daily-now", async (req, res) => {
    try {
      const state = await loadState();
      const formattedMessage = generateDailyReportText(state.requests || [], state.dailyReportSettings?.timezone || "Asia/Tehran");
      const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      const replyMarkup = getReplyKeyboardForUnits(state.requests || []);

      let resultMessage = "";
      let successStatus = false;

      if (state.tgConfig?.useSimulation) {
        const newMsg = {
          id: `sim-manual-${Date.now()}`,
          sender: "bot",
          text: `🌅 *ارسال دستی گزارش روزانه (تست فوری)*\n\n${formattedMessage}`,
          time: nowTime
        };
        state.simulatedMessages = [...(state.simulatedMessages || []), newMsg];
        state.consoleLogs = [
          `[${nowTime}] SUCCESS: Manual daily report simulation triggered with bottom-fixed keyboard.`,
          ...(state.consoleLogs || [])
        ];
        successStatus = true;
        resultMessage = "گزارش با موفقیت در شبیه‌ساز ارسال شد.";
      } else if (state.tgConfig?.enabled && state.tgConfig?.botToken && state.tgConfig?.chatId) {
        const url = `https://api.telegram.org/bot${state.tgConfig.botToken}/sendMessage`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: state.tgConfig.chatId,
            text: formattedMessage,
            parse_mode: 'Markdown',
            reply_markup: replyMarkup
          })
        });
        const data = await response.json();
        if (response.ok && data.ok) {
          state.consoleLogs = [
            `[${nowTime}] SUCCESS: Real Telegram report dispatched with bottom-fixed menu keyboard.`,
            ...(state.consoleLogs || [])
          ];
          state.simulatedMessages = [...(state.simulatedMessages || []), {
            id: `real-manual-${Date.now()}`,
            sender: "bot",
            text: `✅ ارسال واقعی موفقیت‌آمیز گزارش روزانه (تحریک دستی):\n\n${formattedMessage}`,
            time: nowTime
          }];
          successStatus = true;
          resultMessage = "گزارش با موفقیت به تلگرام واقعی ارسال شد.";
        } else {
          throw new Error(data.description || 'unknown');
        }
      } else {
        return res.status(400).json({ error: "سیستم ارسال پیام غیرفعال است یا پیکربندی بات ناقص است." });
      }

      await saveState(state);
      res.json({ success: successStatus, message: resultMessage, preview: formattedMessage });
    } catch (error: any) {
      console.error("Manual report trigger failed:", error);
      res.status(500).json({ error: error.message || "خطا در ارسال دستی گزارش روزانه" });
    }
  });

  // Endpoint 4: Simulate a callback query button click inside the UI preview chat
  app.post("/api/simulate-callback", async (req, res) => {
    try {
      const { callback_data } = req.body;
      const state = await loadState();
      const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

      // Friendly label for the "user" bubble shown in the simulated chat, based on
      // which step of the drill-down flow was tapped.
      let userMsgText = "";
      if (callback_data.startsWith("unit_menu:") || callback_data.startsWith("unit_stats:")) {
        const unitName = callback_data.startsWith("unit_menu:")
          ? callback_data.slice("unit_menu:".length)
          : callback_data.slice("unit_stats:".length);
        userMsgText = `🏢 واحد ${unitName}`;
      } else if (callback_data.startsWith("ucat:")) {
        userMsgText = `🔙 بازگشت به انتخاب دسته`;
      } else if (callback_data.startsWith("cat:")) {
        const [, unitHash, status] = callback_data.split(":");
        const unitName = resolveUnitByHash(state.requests || [], unitHash) || "نامشخص";
        const meta = getStatusMeta(status);
        userMsgText = `${meta.emoji} ${meta.label} — واحد ${unitName}`;
      } else if (callback_data.startsWith("reqdetail:")) {
        const [, , , reqHash] = callback_data.split(":");
        const reqNo = resolveReqNoByHash(state.requests || [], reqHash) || "نامشخص";
        userMsgText = `📄 مشاهده جزئیات سند ${reqNo}`;
      } else if (callback_data === "global_deficit_report") {
        userMsgText = `📊 دریافت کل کسری‌های انبار`;
      } else {
        return res.status(400).json({ error: "دیتا نامعتبر" });
      }

      const dispatchResult = dispatchTelegramCallback(callback_data, state.requests || [], state.dailyReportSettings);
      if (!dispatchResult) {
        return res.status(400).json({ error: "دیتا نامعتبر" });
      }

      // Append User message (simulation click)
      const userMsgId = `sim-user-${Date.now()}`;
      state.simulatedMessages = [
        ...(state.simulatedMessages || []),
        {
          id: userMsgId,
          sender: "user",
          text: userMsgText,
          time: nowTime
        }
      ];

      // Append Bot response, carrying its own inline keyboard for the next step
      const botMsgId = `sim-bot-${Date.now()}`;
      state.simulatedMessages.push({
        id: botMsgId,
        sender: "bot",
        text: dispatchResult.text,
        time: nowTime,
        reply_markup: dispatchResult.reply_markup?.inline_keyboard ? dispatchResult.reply_markup : undefined
      });

      // Log to terminal
      state.consoleLogs = [
        `[${nowTime}] SUCCESS: Simulated bottom keyboard click processed for: ${callback_data}`,
        ...(state.consoleLogs || [])
      ];

      await saveState(state);
      res.json({ success: true, messages: state.simulatedMessages });
    } catch (error: any) {
      console.error("Simulation callback failed:", error);
      res.status(500).json({ error: error.message || "خطا در شبیه‌سازی کلیک دکمه" });
    }
  });

  // Endpoint 5: Register webhook for real Telegram Bot
  app.post("/api/register-webhook", async (req, res) => {
    try {
      const { origin } = req.body;
      const state = await loadState();
      const token = state.tgConfig?.botToken;
      
      if (!token) {
        return res.status(400).json({ error: "توکن بات تلگرام تنظیم نشده است." });
      }

      // Generate (or reuse) a secret token so we can verify incoming webhook calls really come from Telegram
      let webhookSecret = state.tgWebhookSecret;
      if (!webhookSecret) {
        webhookSecret = crypto.randomBytes(24).toString("hex");
        state.tgWebhookSecret = webhookSecret;
      }

      const webhookUrl = `${origin}/api/telegram-webhook`;
      const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: webhookUrl, secret_token: webhookSecret })
      });
      
      const data = await response.json();
      const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      
      if (response.ok && data.ok) {
        state.consoleLogs = [
          `[${nowTime}] SUCCESS: Dynamic Webhook registered successfully on Telegram: ${webhookUrl}`,
          ...(state.consoleLogs || [])
        ];
        await saveState(state);
        res.json({ success: true, message: "وب‌هوک با موفقیت روی سرورهای تلگرام ثبت شد.", url: webhookUrl });
      } else {
        throw new Error(data.description || "unknown");
      }
    } catch (err: any) {
      const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      const state = await loadState();
      state.consoleLogs = [
        `[${nowTime}] ERROR: Webhook registration failed: ${err.message || err}`,
        ...(state.consoleLogs || [])
      ];
      await saveState(state);
      res.status(500).json({ error: err.message || "خطا در تنظیم وب‌هوک تلگرام" });
    }
  });

  // Endpoint 6: Webhook receiver for real-time Telegram Bot updates (clicks and commands)
  app.post("/api/telegram-webhook", async (req, res) => {
    try {
      const state = await loadState();

      // Verify this request actually came from Telegram (not a forged POST from a random visitor)
      if (state.tgWebhookSecret) {
        const incomingSecret = req.headers["x-telegram-bot-api-secret-token"];
        if (incomingSecret !== state.tgWebhookSecret) {
          return res.sendStatus(401);
        }
      }

      const { message, callback_query } = req.body;
      const token = state.tgConfig?.botToken;

      if (!token) {
        return res.sendStatus(200);
      }

      // Handle Callback Query (if any old inline glass button remains)
      if (callback_query) {
        const callbackId = callback_query.id;
        const callbackData = callback_query.data;
        const fromChatId = callback_query.message?.chat?.id;
        
        // Stop loading spinner indicator on user's Telegram client
        await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callback_query_id: callbackId })
        });

        const dispatchResult = dispatchTelegramCallback(callbackData, state.requests || [], state.dailyReportSettings);

        if (dispatchResult && fromChatId) {
          // Send the appropriate step of the drill-down flow (category menu, request
          // list, or full request detail), each with its own inline keyboard.
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: fromChatId,
              text: dispatchResult.text,
              parse_mode: "Markdown",
              reply_markup: dispatchResult.reply_markup
            })
          });

          // Log transaction
          const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
          state.consoleLogs = [
            `[${nowTime}] SUCCESS: Webhook successfully handled callback query '${callbackData}' from Telegram Chat ID ${fromChatId}`,
            ...(state.consoleLogs || [])
          ];
          await saveState(state);
        }
      }

      // Handle standard text commands and custom bottom keyboard button presses
      if (message && message.text) {
        const fromChatId = message.chat.id;
        const text = message.text.trim();

        if (text.startsWith("🏢 واحد ")) {
          const unitName = text.replace("🏢 واحد ", "").trim();
          const menu = buildCategoryMenu(unitName);

          // Ask which category (تامین‌شده / ناقص / تامین‌نشده) before showing anything else
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: fromChatId,
              text: menu.text,
              parse_mode: "Markdown",
              reply_markup: menu.reply_markup
            })
          });

          const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
          state.consoleLogs = [
            `[${nowTime}] SUCCESS: Webhook sent category chooser for unit '${unitName}' to Telegram Chat ID ${fromChatId}`,
            ...(state.consoleLogs || [])
          ];
          await saveState(state);
        } else if (text === "📊 دریافت کل کسری‌های انبار" || text.includes("کل کسری")) {
          const responseText = generateDailyReportText(state.requests || [], state.dailyReportSettings?.timezone || "Asia/Tehran");

          // Send the detailed report to the user on Telegram
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: fromChatId,
              text: responseText,
              parse_mode: "Markdown",
              reply_markup: getReplyKeyboardForUnits(state.requests || [])
            })
          });

          // Log transaction
          const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
          state.consoleLogs = [
            `[${nowTime}] SUCCESS: Webhook successfully handled text button click '${text}' from Telegram Chat ID ${fromChatId}`,
            ...(state.consoleLogs || [])
          ];
          await saveState(state);
        } else if (text.startsWith("/start") || text.includes("منو") || text.includes("گزارش") || text.toLowerCase().includes("stats")) {
          const menuText = `👋 *به سامانه پایش و مانیتورینگ متریال انبار (شرکت حفاری استوان کیش) خوش آمدید.*\n\n` +
            `لطفاً برای دریافت آمار زنده و لحظه‌ای هریک از واحدهای درخواست‌کننده دکل P21، روی دکمه‌های شیشه‌ای کیبورد در پایین صفحه ضربه بزنید:`;
          
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: fromChatId,
              text: menuText,
              parse_mode: "Markdown",
              reply_markup: getReplyKeyboardForUnits(state.requests || [])
            })
          });
        }
      }

      res.sendStatus(200);
    } catch (error: any) {
      console.error("Telegram webhook processing failed:", error);
      res.sendStatus(200); // Always return 200 to Telegram
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
