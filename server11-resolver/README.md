# Panduan Pasang di Pterodactyl (Server 11 Resolver)

Folder ini berisi backend service mandiri untuk menyelesaikan link streaming Server 11.

---

## 1. Persiapan di Pterodactyl Panel

1. **Buat Server Baru di Pterodactyl:**
   - **Egg:** Pilih **Node.js** (Generic Node.js / Node 18, 20, atau 22).
   - **RAM:** Minimal 1 GB (disarankan 2 GB karena menjalankan Chromium headless).
   - **Disk:** Minimal 2 GB.
   - **Startup Command:** `node server.js` atau `npm start`.

2. **Upload File ke Server Pterodactyl:**
   Upload 3 file berikut ke direktori root server Pterodactyl Anda:
   - `package.json`
   - `server.js`
   - `scrape_helper.cjs`

3. **Install Dependencies:**
   Buka menu **Console** di Pterodactyl, lalu jalankan:
   ```bash
   npm install
   ```
   *Catatan:* Jika Pterodactyl Anda membutuhkan paket Chromium linux, pastikan Node.js egg Anda mendukung Puppeteer atau jalankan:
   ```bash
   npx puppeteer browsers install chrome
   ```

4. **Start Server:**
   Klik tombol **Start** di Pterodactyl.
   Catat IP dan Port server Anda, misalnya: `http://123.45.67.89:30001` atau domain Anda.

---

## 2. Hubungkan ke Website Anda

Di website Kita Nonton Yuk, buat / edit file `.env` di root proyek:
```env
VITE_SERVER11_RESOLVER_URL=http://IP_PTERODACTYL_ANDA:PORT_ANDA
```
*Contoh:*
```env
VITE_SERVER11_RESOLVER_URL=https://resolver.ykn.my.id
```

---

## 3. Test Endpoint

Untuk mengetes apakah server resolver Anda sudah aktif, buka di browser:
```
http://IP_PTERODACTYL_ANDA:PORT/health
```
Dan coba tes film:
```
http://IP_PTERODACTYL_ANDA:PORT/api/resolve?slug=the-voice-of-hind-rajab-2025
```
Responnya akan berupa JSON berisi `streamUrl` (HLS .m3u8) dan `subtitles` (Indonesian .vtt)!
