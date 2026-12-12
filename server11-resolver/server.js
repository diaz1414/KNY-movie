const express = require('express');
const cors = require('cors');
const { resolveStream } = require('./scrape_helper.cjs');

const app = express();
const PORT = process.env.PORT || process.env.SERVER_PORT || 3001;

app.use(cors({ origin: '*' }));
app.use(express.json());

// In-Memory Cache (TTL: 50 menit)
const streamCache = new Map();

function cleanSlug(title, year) {
  if (!title) return '';
  const cleanTitle = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return year ? `${cleanTitle}-${year}` : cleanTitle;
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Server 11 Stream Resolver', time: new Date() });
});

app.get('/api/resolve', async (req, res) => {
  const { slug, title, year } = req.query;
  const targetSlug = slug || cleanSlug(title, year);

  if (!targetSlug) {
    return res.status(400).json({ success: false, message: 'Parameter "slug" atau "title" wajib diisi.' });
  }

  // 1. Cek Cache
  if (streamCache.has(targetSlug)) {
    const cached = streamCache.get(targetSlug);
    if (Date.now() < cached.expiresAtMs) {
      console.log(`[Cache HIT] ${targetSlug}`);
      return res.json({ success: true, cached: true, ...cached.data });
    }
    streamCache.delete(targetSlug);
  }

  console.log(`[Cache MISS] Mengambil data baru untuk: ${targetSlug}...`);

  // 2. Jalankan Resolver
  try {
    const result = await resolveStream(targetSlug);
    if (!result || !result.streamUrl) {
      return res.status(404).json({
        success: false,
        message: 'Tayangan belum tersedia di Server 11.'
      });
    }

    // Cache selama 50 menit
    streamCache.set(targetSlug, {
      expiresAtMs: Date.now() + 50 * 60 * 1000,
      data: result
    });

    res.json({ success: true, cached: false, ...result });
  } catch (err) {
    console.error(`[Error] ${targetSlug}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`===============================================`);
  console.log(`🚀 Server 11 Resolver aktif di port: ${PORT}`);
  console.log(`Endpoint: http://0.0.0.0:${PORT}/api/resolve`);
  console.log(`===============================================`);
});
