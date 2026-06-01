/**
 * STILBERATUNG · BACKEND (Node.js / Express)
 * Friseur Bergemann, Bochum
 */

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const OpenAI = require("openai");
const { toFile } = require("openai/uploads");

const app = express();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// CORS: erlaubt vorerst ALLE Adressen, damit der Test sicher klappt.
// Fürs echte Live-Gehen später auf die eigene Domain einschränken.
app.use(cors());

// gpt-image-1 funktioniert heute zuverlässig (läuft bis Okt 2026).
const IMAGE_MODEL = "gpt-image-1";
const IMAGE_QUALITY = "medium";
const IMAGE_SIZE = "1024x1024";

// Einfaches Kosten-Limit: max. 5 Generierungen pro IP / Stunde.
const LIMIT = 5;
const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map();
function rateLimit(req, res, next) {
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip;
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    return res.status(429).json({ error: "Zu viele Anfragen. Bitte in einer Stunde erneut." });
  }
  recent.push(now);
  hits.set(ip, recent);
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function buildPrompt(w) {
  const { laenge, stil, farbe, anlass, pflege } = w;
  return [
    "Editiere ausschließlich Frisur und Haarfarbe dieser Person.",
    "Erhalte das Gesicht, die Identität, die Gesichtsform, Augenfarbe,",
    "Augenbrauen, Mund, Wangen, Ohren und den Hautton exakt unverändert.",
    "Fotorealistisch, natürliches Licht, professionelle Salon-Qualität.",
    `Wunschlänge: ${laenge}. Stilrichtung: ${stil}.`,
    `Haarfarbe-Richtung: ${farbe}. Anlass: ${anlass}. Pflegeaufwand: ${pflege}.`,
    "Die neue Frisur soll zur Gesichtsform passen und schmeichelhaft wirken.",
  ].join(" ");
}

app.post("/api/stilberatung", rateLimit, upload.single("front"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Kein Foto übermittelt." });
    const wishes = JSON.parse(req.body.wishes || "{}");
    const prompt = buildPrompt(wishes);

    const imageFile = await toFile(req.file.buffer, "kunde.png", { type: req.file.mimetype });

    const result = await openai.images.edit({
      model: IMAGE_MODEL,
      image: imageFile,
      prompt,
      n: 3,
      size: IMAGE_SIZE,
      quality: IMAGE_QUALITY,
    });

    const looks = result.data.map(d => `data:image/png;base64,${d.b64_json}`);
    req.file.buffer = null; // DSGVO: Foto nicht speichern
    res.json({ looks });
  } catch (err) {
    console.error("Generierung fehlgeschlagen:", err);
    res.status(500).json({ error: "Generierung fehlgeschlagen. Bitte erneut versuchen." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Stilberatung-Backend läuft auf Port ${PORT}`));

