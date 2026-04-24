const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const multer = require("multer");

const app = express();
const PORT = process.env.PORT || 3000;
const MOVIES_DIR = path.join(__dirname, "uploads/movies");

// Crear carpeta si no existe
if (!fs.existsSync(MOVIES_DIR)) fs.mkdirSync(MOVIES_DIR, { recursive: true });

// ─── CORS ────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-admin", "Range"],
  exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length"]
}));
app.options("*", cors()); // preflight para todos los endpoints

app.use(express.json());

// ─── STREAMING DE VIDEO (con soporte Range para que el player funcione) ──────
app.get("/uploads/movies/:filename", (req, res) => {
  const filePath = path.join(MOVIES_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Video no encontrado" });

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    // Streaming parcial (necesario para seek en el video)
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": "video/mp4",
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// ─── API: LISTAR ARCHIVOS ─────────────────────────────────────────────────────
app.get("/api/files", (req, res) => {
  const videoExts = [".mp4", ".mkv", ".avi", ".mov", ".wmv", ".webm", ".m4v"];
  try {
    const files = fs.readdirSync(MOVIES_DIR)
      .filter(f => videoExts.includes(path.extname(f).toLowerCase()))
      .map(f => {
        const stat = fs.statSync(path.join(MOVIES_DIR, f));
        const sizeBytes = stat.size;
        const size = sizeBytes > 1e9
          ? (sizeBytes / 1e9).toFixed(2) + " GB"
          : (sizeBytes / 1e6).toFixed(1) + " MB";
        return {
          name: f,
          size,
          modified: stat.mtime.toISOString().slice(0, 16).replace("T", " "),
          url: `http://142.132.152.157:${PORT}/uploads/movies/${encodeURIComponent(f)}`
        };
      })
      .sort((a, b) => b.modified.localeCompare(a.modified));
    res.json(files);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── API: LISTAR PELÍCULAS (fallback si Firestore no disponible) ──────────────
app.get("/api/movies", (req, res) => {
  const videoExts = [".mp4", ".mkv", ".avi", ".mov", ".wmv", ".webm", ".m4v"];
  const metaPath = path.join(__dirname, "data/movies.json");
  if (fs.existsSync(metaPath)) {
    return res.json(JSON.parse(fs.readFileSync(metaPath, "utf8")));
  }
  const files = fs.readdirSync(MOVIES_DIR)
    .filter(f => videoExts.includes(path.extname(f).toLowerCase()))
    .map(f => ({
      id: Buffer.from(f).toString("hex").slice(0, 16),
      title: path.basename(f, path.extname(f)).replace(/[._-]/g, " "),
      videoUrl: `http://142.132.152.157:${PORT}/uploads/movies/${encodeURIComponent(f)}`,
      poster: null, backdrop: null, year: "", genre: "", overview: "", rating: ""
    }));
  res.json(files.reverse());
});

// ─── UPLOAD ───────────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, MOVIES_DIR),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._\-]/g, "_");
    const dest = path.join(MOVIES_DIR, safe);
    cb(null, fs.existsSync(dest)
      ? `${path.basename(safe, path.extname(safe))}_${Date.now()}${path.extname(safe)}`
      : safe);
  }
});
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 * 1024 } });

app.post("/upload", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No se recibió archivo" });
  res.json({
    success: true,
    filename: req.file.filename,
    url: `http://142.132.152.157:${PORT}/uploads/movies/${encodeURIComponent(req.file.filename)}`,
    size: req.file.size
  });
});

// ─── ARCHIVOS ESTÁTICOS (index.html, admin.html) ──────────────────────────────
app.use(express.static(path.join(__dirname, "public")));

app.listen(PORT, () => {
  console.log(`✅ xPlay server corriendo en http://142.132.152.157:${PORT}`);
  console.log(`📂 Videos en: ${MOVIES_DIR}`);
});
