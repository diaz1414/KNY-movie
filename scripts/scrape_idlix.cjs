/**
 * scrape_idlix.cjs — Idlix Stream & Subtitle Extractor
 *
 * Cara penggunaan:
 *   node scripts/scrape_idlix.cjs "https://z2.idlixku.com/movie/the-voice-of-hind-rajab-2025"
 *   node scripts/scrape_idlix.cjs "farha-2021"
 */

const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs');
puppeteer.use(StealthPlugin());

const inputArg = process.argv[2] || 'the-voice-of-hind-rajab-2025';
const movieSlug = inputArg.includes('/') ? inputArg.split('/').filter(Boolean).pop() : inputArg;
const TARGET_URL = `https://z2.idlixku.com/movie/${movieSlug}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForCloudflare(page, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const title = await page.title().catch(() => '');
    if (!title.includes('Just a moment')) return;
    await sleep(1000);
  }
}

async function scrapeIdlix(slug) {
  console.log('='.repeat(60));
  console.log(`🎬 IDLIX STREAM RESOLVER`);
  console.log(`Target: ${TARGET_URL}`);
  console.log('='.repeat(60));

  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--window-size=1366,768'
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );

    console.log('\n[1/5] Membuka halaman Idlix & bypass Cloudflare...');
    await page.goto(TARGET_URL, { waitUntil: 'networkidle2', timeout: 35000 });
    await waitForCloudflare(page);
    await sleep(2000);

    console.log('[2/5] Mengambil metadata film dari API Idlix...');
    const movieData = await page.evaluate(async (s) => {
      const res = await fetch(`https://z2.idlixku.com/api/movies/${s}`, {
        headers: { Accept: 'application/json' },
        credentials: 'include'
      });
      return await res.json();
    }, slug);

    if (!movieData || !movieData.id) {
      console.error('❌ Gagal mendapatkan detail film. Cek apakah slug benar.');
      return null;
    }

    console.log(`    Judul     : ${movieData.title} (${movieData.releaseDate ? movieData.releaseDate.slice(0, 4) : '-'})`);
    console.log(`    Movie ID  : ${movieData.id}`);
    console.log(`    Has Video : ${movieData.hasVideo}`);
    console.log(`    Kualitas  : ${movieData.quality || 'HD'}`);

    if (!movieData.hasVideo) {
      console.log('⚠️ Film ini belum memiliki video di Idlix.');
      return null;
    }

    console.log('\n[3/5] Mengambil sesi playback (/api/watch/play-info/movie)...');
    const playInfo = await page.evaluate(async (id) => {
      const res = await fetch(`https://z2.idlixku.com/api/watch/play-info/movie/${id}`, {
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include'
      });
      return await res.json();
    }, movieData.id);

    if (!playInfo || (!playInfo.gateToken && playInfo.kind !== 'pentos')) {
      console.error('❌ Tidak dapat menginisialisasi sesi putar:', playInfo);
      return null;
    }

    let pentosSession = null;

    if (playInfo.kind === 'pentos') {
      pentosSession = playInfo;
    } else if (playInfo.gateToken) {
      console.log('[4/5] Menunggu gate countdown (15 detik anti-bot/iklan)...');
      let gateToken = playInfo.gateToken;
      let serverNow = playInfo.serverNow || Date.now();
      let unlockAt = playInfo.unlockAt || serverNow;

      for (let attempt = 1; attempt <= 10; attempt++) {
        const remaining = Math.max(0, unlockAt - serverNow);
        if (remaining > 0) {
          console.log(`    Menunggu countdown: ${(remaining / 1000).toFixed(1)} detik...`);
          await sleep(remaining + 300);
        }

        const claimRes = await page.evaluate(async (token) => {
          const res = await fetch('https://z2.idlixku.com/api/watch/session/claim', {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify({ gateToken: token })
          });
          return await res.json();
        }, gateToken);

        if (claimRes.kind === 'pentos') {
          pentosSession = claimRes;
          console.log('    ✅ Gate terbuka, sesi Pentos berhasil diperoleh!');
          break;
        } else if (claimRes.kind === 'pending') {
          serverNow = claimRes.serverNow;
          unlockAt = claimRes.unlockAt || (serverNow + claimRes.remainingMs);
          const waitMs = Math.max(500, Math.min(claimRes.remainingMs || 3000, 5000));
          await sleep(waitMs);
        } else {
          console.log('    Respons klaim:', claimRes);
          break;
        }
      }
    }

    if (!pentosSession) {
      console.error('❌ Gagal klaim sesi streaming.');
      return null;
    }

    console.log('\n[5/5] Menukar sesi klaim ke URL streaming Pentos (' + pentosSession.redeemUrl + ')...');
    const redeemRes = await page.evaluate(async (p) => {
      const res = await fetch(p.redeemUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claim: p.claim, mode: 'browser' }),
        credentials: 'omit',
        cache: 'no-store'
      });
      return await res.json();
    }, pentosSession);

    if (redeemRes.code !== 'ok' || !redeemRes.url) {
      console.error('❌ Gagal mendapatkan URL stream dari provider:', redeemRes);
      return null;
    }

    const finalResult = {
      title: movieData.title,
      slug: movieData.slug,
      quality: movieData.quality || 'HD',
      tmdbId: movieData.tmdbId,
      imdbId: movieData.imdbId,
      streamUrl: redeemRes.url,
      streamType: 'application/x-mpegURL (HLS)',
      subtitles: redeemRes.subtitles || [],
      videoId: pentosSession.videoId,
      ttlSeconds: redeemRes.ttlSeconds || 3600,
      expiresAt: new Date(redeemRes.expiresAt * 1000).toLocaleString('id-ID'),
      scrapedAt: new Date().toISOString()
    };

    console.log('\n' + '='.repeat(60));
    console.log('🎉 HASIL SCRAPING STREAMING IDLIX BERHASIL:');
    console.log('='.repeat(60));
    console.log(`Judul        : ${finalResult.title}`);
    console.log(`Stream HLS   : ${finalResult.streamUrl}`);
    console.log(`Subtitles    : ${finalResult.subtitles.length > 0 ? finalResult.subtitles.map(s => `[${s.lang}] ${s.path}`).join(', ') : 'Tidak ada'}`);
    console.log(`Kedaluwarsa  : ${finalResult.expiresAt}`);
    console.log('='.repeat(60));

    const outPath = `scripts/idlix_${slug}.json`;
    fs.writeFileSync(outPath, JSON.stringify(finalResult, null, 2), 'utf8');
    console.log(`\nDisimpan ke: ${outPath}\n`);

    return finalResult;
  } finally {
    await browser.close();
  }
}

scrapeIdlix(movieSlug).catch(console.error);
