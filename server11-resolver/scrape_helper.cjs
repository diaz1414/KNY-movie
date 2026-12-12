/**
 * scrape_helper.cjs — Stream Extraction Engine for Server 11
 */

const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForCloudflare(page, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const title = await page.title().catch(() => '');
    if (!title.includes('Just a moment')) return;
    await sleep(1000);
  }
}

async function resolveStream(slug) {
  const targetUrl = `https://z2.idlixku.com/movie/${slug}`;
  console.log(`[Resolver] Memproses: ${targetUrl}`);

  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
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

    // 1. Load Halaman
    await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 35000 });
    await waitForCloudflare(page);
    await sleep(2000);

    // 2. Metadata Film
    const movieData = await page.evaluate(async (s) => {
      const res = await fetch(`https://z2.idlixku.com/api/movies/${s}`, {
        headers: { Accept: 'application/json' },
        credentials: 'include'
      });
      return await res.json();
    }, slug);

    if (!movieData || !movieData.id || !movieData.hasVideo) {
      console.log(`[Resolver] Video tidak ditemukan untuk slug: ${slug}`);
      return null;
    }

    // 3. Ambil Tiket Play Info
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
      return null;
    }

    let pentosSession = null;

    if (playInfo.kind === 'pentos') {
      pentosSession = playInfo;
    } else if (playInfo.gateToken) {
      // 4. Tunggu Gate Countdown
      let gateToken = playInfo.gateToken;
      let serverNow = playInfo.serverNow || Date.now();
      let unlockAt = playInfo.unlockAt || serverNow;

      for (let attempt = 1; attempt <= 10; attempt++) {
        const remaining = Math.max(0, unlockAt - serverNow);
        if (remaining > 0) {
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
          break;
        } else if (claimRes.kind === 'pending') {
          serverNow = claimRes.serverNow;
          unlockAt = claimRes.unlockAt || (serverNow + claimRes.remainingMs);
          const waitMs = Math.max(500, Math.min(claimRes.remainingMs || 3000, 5000));
          await sleep(waitMs);
        } else {
          break;
        }
      }
    }

    if (!pentosSession) return null;

    // 5. Tukar Claim ke Partner Stream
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
      return null;
    }

    return {
      title: movieData.title,
      slug: movieData.slug,
      quality: movieData.quality || 'HD',
      streamUrl: redeemRes.url,
      subtitles: redeemRes.subtitles || [],
      ttlSeconds: redeemRes.ttlSeconds || 3600,
      expiresAt: redeemRes.expiresAt
    };

  } finally {
    await browser.close();
  }
}

module.exports = { resolveStream };
