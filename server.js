const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { nanoid } = require('nanoid');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Directories ---
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DATA_DIR = path.join(__dirname, 'data');
const LINKS_FILE = path.join(DATA_DIR, 'links.json');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// --- Link Store ---
let linkStore = new Map();

function loadLinks() {
  try {
    if (fs.existsSync(LINKS_FILE)) {
      const data = JSON.parse(fs.readFileSync(LINKS_FILE, 'utf-8'));
      linkStore = new Map(Object.entries(data));
      console.log(`Loaded ${linkStore.size} links from disk.`);
    }
  } catch (err) {
    console.error('Failed to load links:', err.message);
  }
}

function saveLinks() {
  try {
    const obj = Object.fromEntries(linkStore);
    fs.writeFileSync(LINKS_FILE, JSON.stringify(obj, null, 2));
  } catch (err) {
    console.error('Failed to save links:', err.message);
  }
}

loadLinks();

// --- Multer Config (2 GB limit) ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const id = nanoid(12);
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${id}_${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 } // 2 GB
});

// --- Middleware ---
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- API Routes ---

// Upload a file
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }

  const hours = parseFloat(req.body.hours) || 24;
  const clampedHours = Math.max(1, Math.min(168, hours)); // 1h to 7 days
  const id = nanoid(10);
  const now = Date.now();

  const linkData = {
    id,
    filename: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size,
    mimeType: req.file.mimetype,
    uploadedAt: now,
    expiresAt: now + clampedHours * 60 * 60 * 1000,
    downloads: 0
  };

  linkStore.set(id, linkData);
  saveLinks();

  console.log(`[UPLOAD] ${linkData.originalName} (${formatBytes(linkData.size)}) — expires in ${clampedHours}h — ID: ${id}`);

  // Dynamically use the host the user accessed (works for local, network, and public URLs)
  const protocol = req.get('x-forwarded-proto') || req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host');
  res.json({
    id,
    link: `${protocol}://${host}/?id=${id}`,
    originalName: linkData.originalName,
    size: linkData.size,
    expiresAt: linkData.expiresAt,
    hours: clampedHours
  });
});

// Get file info
app.get('/api/file/:id', (req, res) => {
  const link = linkStore.get(req.params.id);

  if (!link) {
    return res.status(404).json({ error: 'Link not found or has expired.' });
  }

  if (Date.now() > link.expiresAt) {
    deleteLink(link);
    return res.status(410).json({ error: 'This link has expired.' });
  }

  res.json({
    originalName: link.originalName,
    size: link.size,
    mimeType: link.mimeType,
    uploadedAt: link.uploadedAt,
    expiresAt: link.expiresAt,
    downloads: link.downloads
  });
});

// Download a file
app.get('/api/download/:id', (req, res) => {
  const link = linkStore.get(req.params.id);

  if (!link) {
    return res.status(404).json({ error: 'Link not found or has expired.' });
  }

  if (Date.now() > link.expiresAt) {
    deleteLink(link);
    return res.status(410).json({ error: 'This link has expired.' });
  }

  const filePath = path.join(UPLOADS_DIR, link.filename);

  if (!fs.existsSync(filePath)) {
    linkStore.delete(link.id);
    saveLinks();
    return res.status(404).json({ error: 'File not found on server.' });
  }

  link.downloads++;
  saveLinks();

  console.log(`[DOWNLOAD] ${link.originalName} — download #${link.downloads} — ID: ${link.id}`);

  res.download(filePath, link.originalName);
});

// Stats
app.get('/api/stats', (req, res) => {
  let totalSize = 0;
  let activeLinks = 0;
  const now = Date.now();

  for (const link of linkStore.values()) {
    if (now <= link.expiresAt) {
      totalSize += link.size;
      activeLinks++;
    }
  }

  res.json({
    activeLinks,
    totalStorageUsed: totalSize,
    totalStorageFormatted: formatBytes(totalSize)
  });
});

// --- Cleanup expired files ---
function deleteLink(link) {
  const filePath = path.join(UPLOADS_DIR, link.filename);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.error(`Failed to delete file ${link.filename}:`, err.message);
  }
  linkStore.delete(link.id);
  saveLinks();
  console.log(`[EXPIRED] Deleted ${link.originalName} — ID: ${link.id}`);
}

function cleanupExpired() {
  const now = Date.now();
  let cleaned = 0;

  for (const [id, link] of linkStore.entries()) {
    if (now > link.expiresAt) {
      deleteLink(link);
      cleaned++;
    }
  }

  if (cleaned > 0) {
    console.log(`[CLEANUP] Removed ${cleaned} expired file(s).`);
  }
}

// Run cleanup every 60 seconds
setInterval(cleanupExpired, 60 * 1000);

// --- Helpers ---
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal (loopback) and non-IPv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

// --- Sitemap for Google ---
app.get('/sitemap.xml', (req, res) => {
  const protocol = req.get('x-forwarded-proto') || req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host');
  const baseUrl = `${protocol}://${host}`;
  
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
  
  res.header('Content-Type', 'application/xml');
  res.send(sitemap);
});

// --- SPA fallback ---
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// --- Start (bind to 0.0.0.0 so all devices on the network can access) ---
app.listen(PORT, '0.0.0.0', () => {
  const localIP = getLocalIP();
  console.log(`\n  DropLink is running!`);
  console.log(`  ➜ Local:   http://localhost:${PORT}`);
  console.log(`  ➜ Network: http://${localIP}:${PORT}  ← use this on phones/tablets\n`);
  cleanupExpired(); // Clean on startup
});
