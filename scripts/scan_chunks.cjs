const https = require('https');
const fs = require('fs');

const DPL = '20261025122532-405cfa5031e7';
// Ambil SEMUA chunks dari HTML dump
const html = fs.readFileSync('scripts/idlix_play_dump.html', 'utf-8');
const chunkRe = /\/_next\/static\/chunks\/([a-zA-Z0-9._-]+)\.js/g;
const chunks = new Set();
let m;
while ((m = chunkRe.exec(html)) !== null) chunks.add(m[1]);
console.log('Total chunks: ' + chunks.size);

function fetchChunk(name) {
  return new Promise((resolve) => {
    const url = 'https://z2.idlixku.com/_next/static/chunks/' + name + '.js?dpl=' + DPL;
    const req = https.request(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://z2.idlixku.com/'
      }
    }, res => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => resolve({ name, status: res.statusCode, data }));
    });
    req.on('error', () => resolve({ name, status: 0, data: '' }));
    req.end();
  });
}

const KEYWORDS = ['source','stream','video','server','embed','watch','link','player'];

async function main() {
  const allFound = {};
  
  for (const name of chunks) {
    const r = await fetchChunk(name);
    if (r.status !== 200 || !r.data || r.data.length < 100) continue;
    
    const text = r.data;
    const found = [];
    
    // Cari semua string patterns yang menarik (termasuk template literals)
    // Pattern 1: string biasa
    [/"[^"]{5,100}"/g, /'[^']{5,100}'/g].forEach(re => {
      let m;
      while ((m = re.exec(text)) !== null) {
        const v = m[0].slice(1,-1);
        if (KEYWORDS.some(k => v.toLowerCase().includes(k)) && 
            (v.startsWith('/api/') || v.startsWith('/watch') || v.startsWith('/stream') || v.includes('/api/'))) {
          found.push(v);
        }
      }
    });
    
    // Pattern 2: URL-like strings
    const re2 = /\/api\/[a-zA-Z0-9\/_-]+/g;
    while ((m = re2.exec(text)) !== null) {
      if (m[0].length > 5 && m[0].length < 80) found.push(m[0]);
    }
    
    if (found.length > 0) {
      const unique = [...new Set(found)];
      allFound[name] = unique;
      console.log('\n=== ' + name + ' ===');
      unique.forEach(v => console.log('  ' + v));
    }
  }
  
  fs.writeFileSync('scripts/idlix_api_routes.json', JSON.stringify(allFound, null, 2), 'utf-8');
}
main().catch(console.error);
