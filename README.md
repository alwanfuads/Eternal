# Eternal Realms

Dunia terbuka xianxia 16 × 16 km untuk browser dan Android: terrain berkesinambungan, enam region, peta dunia 2D dan 3D, minimap, kompas, navigasi, penemuan wilayah, dan server multiplayer. Dibangun dengan Three.js (WebGL 2) dan TypeScript.

## Menjalankan

Butuh Node.js 22.18 atau lebih baru.

```sh
npm ci
npm run dev                  # http://localhost:5173, mode pengembang aktif
npm run build                # hasil di dist/
npm run server               # server game + dist/ di http://localhost:8787
npm run server -- --dev      # sama, teleport pengembang diizinkan
```

Main bersama: buka Menu, isi alamat server, atau tambahkan `?server=ws://localhost:8787` ke URL. Halaman `https` dan aplikasi Android hanya bisa memakai `wss://`, jadi pasang server di belakang proxy TLS.

| Perintah | Guna |
| --- | --- |
| `npm test` | uji koordinat, terrain, landmark, rute, server (tanpa browser) |
| `npm run build && npm run check` | memainkan hasil build di Chromium (butuh Playwright): `solo`, `map`, atau `online` bisa dijalankan sendiri |
| `npm run page` | membuat `dist-page/`, versi untuk halaman artifact Claude (aset dikemas sebagai JSON, tanpa multiplayer) |
| `npm run bake` | membuat ulang atlas peta dan grid navigasi. **Wajib setelah mengubah bentuk dunia di `src/world`**; uji `baked data` gagal bila lupa |

## Kendali

| | Keyboard dan mouse | Sentuh |
| --- | --- | --- |
| Bergerak, lari | WASD, Shift | stik di sisi kiri, tombol Run |
| Kamera | seret, roda | seret di sisi kanan, cubit |
| Lompat/naik, turun | Space, C | Jump/Rise, Down |
| Terbang, berkuda, interaksi | F, R, E | Fly, Ride, tombol konteks |
| Peta dunia | M | Map, atau ketuk minimap |
| Mode dan zoom minimap | N, − dan = | tombol di dekat minimap |
| Overlay pengembang | \` atau F3 | Menu, Overlay |

Parameter URL mode pengembang: `?dev&go&at=2500,-1700&heading=0&time=17&q=low` (`go` melewati layar awal, `at` = X,Z atau X,Y,Z). Di build produksi alat pengembang hanya muncul dengan `?dev`.

## Android

`android/` membungkus `dist/` dalam WebView dan berjalan tanpa internet.

```sh
npm run build && cd android && ./gradlew assembleRelease
```

Workflow `.github/workflows/build.yml` menguji dan membangun web. APK uji hanya dibuat bila workflow itu dijalankan manual (Actions > Build and test > Run workflow). Tanpa `ANDROID_KEYSTORE`, APK ditandatangani dengan kunci debug.

## GitHub Pages

`.github/workflows/pages.yml` menerbitkan game ke `https://alwanfuads.github.io/Eternal/` setiap ada perubahan di `main`. Sekali saja, pilih **Settings > Pages > Source: GitHub Actions**. Multiplayer tetap butuh server sendiri dengan alamat `wss://`.

## Dokumen

- [Arsitektur, matematika, dan integrasi](docs/ARCHITECTURE.md)
- [Asal aset dan lisensi](docs/ASSETS.md): baca sebelum merilis
