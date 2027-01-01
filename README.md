# Eternal Realms

Dunia terbuka xianxia 16 × 16 km untuk browser dan Android: terrain berkesinambungan, tujuh region (termasuk peta lama Jade Spirit Valley), peta dunia 2D dan 3D, minimap, kompas, navigasi, penemuan wilayah, tiga hero dengan jurus dan suara, tas, toko, kerajinan, quest, tunggangan, peliharaan, akun (Supabase), dan multiplayer. Dibangun dengan Three.js (WebGL 2) dan TypeScript.

## Menjalankan

Butuh Node.js 22.18 atau lebih baru.

```sh
npm ci
npm run dev                  # http://localhost:5173, mode pengembang aktif
npm run build                # hasil di dist/
npm run server               # server game + dist/ di http://localhost:8787
npm run server -- --dev      # sama, teleport pengembang diizinkan
```

Main bersama ada dua cara. Pemain yang login saling bertemu lewat akunnya (WebRTC langsung antarpemain, termasuk suara; saling tahu alamat IP). Untuk server otoritatif sendiri: buka Menu, isi alamat server, atau tambahkan `?server=ws://localhost:8787` ke URL. Halaman `https` dan aplikasi Android hanya bisa memakai `wss://`, jadi pasang server di belakang proxy TLS.

| Perintah | Guna |
| --- | --- |
| `npm test` | uji koordinat, terrain, landmark, rute, server, tas, kerajinan, quest, kecocokan dengan SQL (tanpa browser) |
| `npm run build && npm run check` | memainkan hasil build di Chromium (butuh Playwright): `solo`, `map`, `online`, atau `lobby` bisa dijalankan sendiri |
| `npm run page` | membuat `dist-page/`, versi untuk halaman artifact Claude (aset dikemas sebagai JSON, tanpa akun dan multiplayer) |
| `npm run valley -- <folder public/assets jade-spirit-valley>` | mengemas ulang peta lama Jade Spirit Valley ke `public/assets/map/valley.bin`; setelah itu jalankan `npm run bake` |
| `npm run bake` | membuat ulang atlas peta dan grid navigasi. **Wajib setelah mengubah bentuk dunia di `src/world`**; uji `baked data` gagal bila lupa |

## Kendali

| | Keyboard dan mouse | Sentuh |
| --- | --- | --- |
| Bergerak, lari | WASD, Shift | stik di sisi kiri, dorong penuh untuk lari |
| Kamera | seret, roda | seret di sisi kanan, cubit |
| Lompat/naik, turun | Space, C | Jump/Rise, Down |
| Terbang, tunggangan, peliharaan, interaksi | X, R, G, E | tombol sayap dan kuda, peliharaan di menu ☰, tombol konteks |
| Serang, jurus | klik atau J; klik kanan atau F, H, Y, U | pedang, tombol jurus |
| Emote, bicara | 1–6, T | tombol wajah di kiri bawah |
| Tas, kerajinan, quest, toko, info | B, Z, Q, O, K | menu ☰ di samping minimap, tas di tengah bawah |
| Pemain online, mikrofon, suara game | L, V, 0 | menu ☰ > Players, mikrofon, Settings |
| Peta dunia | M | ketuk minimap |
| Mode dan zoom minimap | N, − dan = | menu ☰ > Settings |
| Overlay pengembang | \` atau F3 | menu ☰ > Settings, Overlay |
| Sembunyikan semua tombol | menu ☰ > Hide all; klik singkat atau Esc untuk kembali | sama, ketuk singkat |

Parameter URL mode pengembang: `?dev&go&at=2500,-1700&heading=0&time=17&q=low` (`go` melewati layar awal, `at` = X,Z atau X,Y,Z). Di build produksi alat pengembang hanya muncul dengan `?dev`.

## Supabase

Akun dan pertemuan pemain memakai proyek Supabase `eternal-realms`. Seluruh skema ada di `supabase/migrations/`. Tabelnya berada di skema `realm` yang tidak dibuka ke API; browser hanya bisa memanggil fungsi `realm_register`, `realm_login`, `realm_logout`, `realm_save`, `realm_load`, dan `realm_party`. Peringatan "SECURITY DEFINER function executable by anon" di Supabase Advisor untuk keenam fungsi itu memang disengaja: merekalah pintu masuknya, masing-masing memeriksa token sendiri.

Untuk memakai proyek lain: jalankan migrasi itu di sana, lalu ganti alamat dan *publishable key* di `src/core/realm.ts`. Jangan pernah menaruh *service role key* di kode client.

## Android

`android/` membungkus `dist/` dalam WebView dan berjalan tanpa internet.

```sh
npm run build && cd android && ./gradlew assembleRelease
```

Workflow `.github/workflows/build.yml` menguji dan membangun web. APK uji hanya dibuat bila workflow itu dijalankan manual (Actions > Build and test > Run workflow). Tanpa `ANDROID_KEYSTORE`, APK ditandatangani dengan kunci debug.

## GitHub Pages

`.github/workflows/pages.yml` menerbitkan game ke `https://alwanfuads.github.io/Eternal/` setiap ada perubahan di `main`. Sekali saja, pilih **Settings > Pages > Source: GitHub Actions**. Akun dan pertemuan pemain langsung bekerja; server otoritatif tetap butuh alamat `wss://` sendiri.

## Dokumen

- [Arsitektur, matematika, dan integrasi](docs/ARCHITECTURE.md)
- [Asal aset dan lisensi](docs/ASSETS.md): baca sebelum merilis
