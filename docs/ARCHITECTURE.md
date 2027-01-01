# Arsitektur Eternal Realms

Prinsip: **satu fungsi elevasi, satu daftar landmark, satu transform peta.** Terrain, fisika, peta, minimap, pencari rute, dan server membaca sumber yang sama, sehingga penanda dan dunia 3D tidak bisa berbeda.

```
src/world     data dan matematika murni: tanpa three.js, tanpa DOM; dipakai client, worker, server, uji
src/managers  modul bernama dari spesifikasi
src/render    gambar 3D       src/ui   HUD
src/heroes    hero asli: kit jurus, aktor, suara, wajah, kain
src/game      tas, kerajinan, quest (aturan murni)     src/fx   efek jurus
src/workers   terrain, rute, ubin peta
src/core      event, pemain, input, kualitas
src/net       protokol dan client     server/  server otoritatif
```

## A. Arsitektur world map

`WorldMapManager` menggambar lewat `MapView` (mode World, Region, Local) atau `Map3D` (mode 3D). Gambar dasarnya: atlas 2048² (8 m/piksel) yang dipanggang oleh `cartography.ts`, lalu ubin 4, 2, atau 1 m/piksel yang dilukis worker saat peta diperbesar. Di atasnya kabut, rute, bangunan, NPC, monster, sumber daya, pemain lain, landmark, waypoint, dan pemain. Semua penanda dibaca dari data dunia yang hidup:

- bangunan: `ChunkManager.footprints()`, yaitu kotak tabrakan bangunan 3D
- NPC, monster, sumber daya: tabel spawn dan `entityAt(entity, waktu)` yang juga menggerakkan modelnya

Lapisan Sky, Surface, dan Caves dipilih di kepala peta; saat dibuka, lapisan mengikuti posisi pemain.

## B. Sistem koordinat

Tangan kanan: **+X timur, +Z selatan, −Z utara, +Y atas**, 1 unit = 1 m. Asal (0, 0) adalah Origin Stele; Y = 0 permukaan laut. Dunia ±8192 m, area main ±8000 m, chunk 128 m.

Posisi dunia disimpan sebagai `double` dan tidak pernah berubah arti. Hanya adegan render yang digeser: `CoordinatesManager.root` diletakkan di −origin, dan origin berpindah ke kelipatan chunk bila pemain lebih dari 1024 m darinya. Angka yang masuk GPU (float 32-bit) tetap kecil sehingga model tidak bergetar.

Transformasi di `coords.ts`:

| Dari → ke | Rumus |
| --- | --- |
| dunia → region | `p − pusat region` (region = bobot terbesar di titik itu) |
| dunia → chunk | `cx = ⌊x/128⌋`, lokal `x − 128·cx`; id seperti `E09_N07` |
| dunia → peta | `u = (x + 8192)/16384`, `v = (z + 8192)/16384` |
| dunia → layar | `d = (p − pusat)/mpp`, lalu putar: `sx = w/2 + dx·cos a + dz·sin a`, `sy = h/2 − dx·sin a + dz·cos a`, `a` = arah di atas layar |
| layar → dunia | kebalikan persis dari yang di atas |

Peta dan minimap memakai kelas `MapView` yang sama. Peta 3D memakai matriks kamera untuk menggambar dan *ray march* pada relief untuk ketukan; tingginya dikalikan 1,8 dan ini ditulis di layar.

## C. Pelacak posisi

`PlayerPositionTracker` membaca `Player.position` dan menerbitkan event `position` paling sering 10 kali/detik, hanya bila pemain bergerak: X, Y, Z, region, zona, biome, chunk, tinggi tanah, tinggi di atas pijakan, lapisan, keadaan gerak, landmark terdekat. Peta tidak pernah menjadi sumber posisi.

## D. Pelacak arah

Heading 0° utara, 90° timur, 180° selatan, 270° barat, selalu 0 ≤ h < 360:

```
heading(dx, dz) = atan2(dx, −dz)
yaw model       = 180° − heading        (model menghadap +Z)
belok(a, b)     = ((b − a) mod 360 + 540) mod 360 − 180      positif = searah jarum jam
```

`DirectionTracker` membaca arah karakter; `CameraTracker` membaca matriks kamera (heading, yaw, pitch). Keduanya terpisah: memutar kamera tidak mengubah arah karakter.

## E. Minimap

`MinimapManager` menggambar kanvas 2D dari atlas yang sama, tanpa render 3D kedua. Mode: North up, Heading up, Compass. Skala 1, 2, 4, 8 m/piksel. Digambar ulang hanya saat ada perubahan, dibatasi 10, 15, atau 20 kali/detik menurut kualitas. Waypoint di luar lingkaran menjadi panah di tepi.

## F. Kompas

`CompassManager` menggambar pita 150° berpusat pada arah kamera; tanda `^` menunjukkan arah karakter. Arah target dari `NavigationManager.guidance.bearing`, angka yang sama dengan HUD dan overlay.

## G. Registri landmark

`world/landmarks.ts` adalah satu-satunya daftar (id, nama, region, kategori, lapisan, X/Z, deskripsi, radius, jarak pandang, rahasia, interaksi). Y dihitung dari dunia saat dimuat. `LandmarkRegistry` menambahkan apa yang diketahui pemain.

## H. Navigasi dan rute

`WaypointManager` menyimpan satu tujuan: landmark, titik peta, NPC, sumber daya, atau pemain. `PathfindingManager` menjalankan A* di worker pada grid 1024² (16 m per sel) ditambah simpul gua dan tangga giok. Biaya = waktu tempuh: jarak dibagi kecepatan menurut lereng, jalan, air, dan mode.

Empat alternatif dihitung sekaligus: Roads and paths, Over the ridges (panjat), On horseback, In flight. Yang gagal menampilkan alasannya. `NavigationManager` mengikuti kemajuan, menghitung sisa jarak dan waktu, serta merencanakan ulang bila pemain menyimpang lebih dari 45 m (160 m saat terbang). Panduan di dunia 3D: titik cahaya di tanah dan berkas cahaya di tujuan.

## I. Terrain dan chunk

- `elevation.ts` mencampur bentuk tujuh region dengan bobot yang halus di perbatasan, lalu mengukir sungai, danau, ngarai, jalan, dan dataran pemukiman. Hasilnya deterministik. Hanya Jade Spirit Valley yang memakai berkas tinggi.
- `TerrainManager`: quadtree 7 tingkat, 64² sel per ubin, dibuat worker. Ubin kasar tetap tampil sampai keempat anaknya siap; rok di tepi menutup celah antar-LOD. Batas chunk tidak punya jahitan karena tinggi hanya bergantung pada koordinat.
- `ChunkManager`: id, koordinat, region, biome, tinggi, tanaman, makhluk, benda padat, LOD, keadaan; dimuat dari yang terdekat dengan satu cincin cadangan sebelum dibuang.
- Gua, pulau langit, lantai menara, dan jembatan ada di `platforms.ts` dan `caves.ts`. `supportAt(x, y, z)` memilih pijakan menurut Y, sehingga lantai yang bertumpuk tidak tertukar.
- **Jade Spirit Valley** (`world/valley.ts`, `valleySites.ts`): peta lama 2 × 2 km, digeser +2048, +6528. `valley.bin` menyimpan tinggi, jalan, hutan, sawah, dan lantai jembatan serta tangga apa adanya. Di dalam kotak itu tanahnya sama dengan peta asal, kecuali di ujung Jade Road dan mulut gua; 340 m di luarnya melebur ke region tetangga. Modulnya memakai top-level await, jadi worker mendaftarkan pendengar lewat `workers/early.ts` agar pesan pertama tidak hilang.
- Gambar lembah: bangunan di `render/sites.ts` (petak 128 m, versi jauh disederhanakan oleh `coarse.ts`), perahu dan mahkota pohon kota di `render/valley.ts`, taman Puncak Qingyun di `render/peak.ts`. Semuanya baru dimuat saat pemain mendekat.

## J. Kabut dan penemuan

`OPEN_WORLD` di `src/world/constants.ts` sedang **menyala**: peta tanpa kabut, semua lokasi terdaftar, dan setiap Spirit Gate langsung menawarkan semua gerbang lain (server memakai sakelar yang sama, tetapi pemain tetap harus berdiri di sebuah gerbang). Ubah ke `false` untuk mengembalikan kabut dan gerbang yang harus ditemukan dulu. Uraian di bawah berlaku untuk keadaan itu; penemuan tetap dicatat untuk quest.

`Discovery` menyimpan satu bit per chunk dan dua keadaan landmark (terlihat, dicapai). Makin tinggi pemain, makin jauh pandangannya; gua tidak membuka permukaan. Landmark rahasia baru muncul setelah dicapai. Luring: tersimpan di perangkat. Daring: server menjalankan kelas yang sama pada posisi yang sudah ia periksa, dan client hanya menyalin hasilnya.

## K. Event

Modul berbicara lewat `EventBus` (`core/events.ts`), bukan saling membaca keadaan privat.

| Event | Dari | Dipakai oleh |
| --- | --- | --- |
| `position` | PlayerPositionTracker | RegionManager, MapDiscoveryManager, minimap, kompas, peta, HUD |
| `heading`, `camera` | DirectionTracker, CameraTracker | kompas, minimap, peta, HUD |
| `waypoint` | WaypointManager | NavigationManager, kompas, peta, minimap, HUD |
| `route`, `routeFailed`, `arrived` | NavigationManager | peta, minimap, HUD |
| `discovery`, `landmark` | MapDiscoveryManager | FogOfWarManager, peta, HUD |
| `region`, `zone`, `chunk` | RegionManager, PlayerPositionTracker | HUD |
| `rebase`, `teleported` | CoordinatesManager, WorldManager | shader, NavigationManager |

`WorldManager` membuat semua manager dan menjalankan urutan frame: input → pemain → origin → pelacak → streaming → adegan → kamera → antarmuka.

## L. Server multiplayer

`server/world.ts` berisi aturan tanpa jaringan; `server/main.ts` menambahkan WebSocket, batas ukuran dan laju pesan, serta penyimpanan di `server/data` (nama berkas = hash token).

1. Client bergerak seketika (prediksi) dan mengirim posisi 10 kali/detik.
2. Server memeriksa batas dunia, kecepatan, kenaikan, dan batu. Setiap meter menghabiskan anggaran waktu yang hanya terisi oleh jam server, jadi banyak langkah kecil tidak bisa menjadi cepat.
3. Bila ditolak, server mengirim `fix` dengan nomor `epoch` baru. Langkah ber-epoch lama diabaikan.
4. Pemain disimpan dalam sel 256 m; setiap orang hanya menerima pemain dalam 640 m.
5. Pemain lain digambar 130 ms di masa lalu dan diinterpolasi.

Gerbang roh, pengambilan sumber daya, dan penemuan diputuskan server. Teleport ditolak kecuali server dijalankan dengan `--dev`. Tembok bangunan tidak diperiksa server; menembusnya masih mungkin bagi client yang dimodifikasi.

## M. Mode pengembang dan validasi

Overlay (\` atau F3) menampilkan posisi, heading, kamera, region, chunk, biome, elevasi, target, chunk dan ubin termuat, draw call, segitiga, dan FPS. Ketuk peta untuk melihat koordinat dunia, region, chunk, dan semua lantai; tombol Teleport ada di kartu yang sama. Daftar pemeriksaan `world/validate.ts` dijalankan overlay dan `npm test`: sudut, transformasi, proyeksi, batas chunk, landmark, elevasi, gua, kesegaran hasil bake, rute.

## N. Kinerja Android

| | HIGH | MEDIUM | LOW |
| --- | --- | --- | --- |
| skala piksel maksimum | 2 | 1,5 | 1 |
| bayangan | 2048 | 1024 | tidak ada |
| jarak pohon billboard | 1050 m | 750 m | 480 m |
| partikel | 900 | 450 | 150 |
| minimap | 20 Hz | 15 Hz | 10 Hz |

Ponsel mulai di MEDIUM (RAM ≥ 6 GB) atau LOW. Resolusi turun sendiri saat frame lebih dari 29 ms dan naik kembali perlahan. Tekstur tetap terkompresi di GPU (KTX2), pekerjaan berat ada di worker, tanaman memakai *instancing*.

## O. Integrasi

- **Landmark baru**: tambah satu baris di `RAW` (`landmarks.ts`); bangunannya di `SITES` (`render/sites.ts`).
- **Mengubah bentuk dunia**: ubah `geography.ts`, lalu `npm run bake` dan `npm test`.
- **Model dari Blender**: 1 unit = 1 m, +Y atas, menghadap +Z, ekspor GLB ke `public/assets/models`. Nama material (`stone`, `wood`, `roof`, …) dipetakan ke tekstur bersama. `node tools/textures.ts <folder gambar>` mengubah tekstur sumber ke KTX2.
- **Sistem lain** (quest, inventaris): dengarkan event dan panggil `way.toLandmark()`, `way.toPoint()`, atau `registry.get(id)`; jangan menyimpan salinan koordinat.

```ts
world.bus.on('landmark', ({ landmark, state }) => { if (state === 'reached') quest.complete(landmark.id); });
world.way.toLandmark(world.registry.get('LANDMARK_WORLD_TREE_001')!);
```

## P. Hero dan petualangan

`AdventureManager` memegang semua yang melekat pada hero; `WorldManager` tetap memegang dunianya.

- `heroes/kit.ts` dan satu berkas per hero berisi jurus, emote, dan isyarat efek. `Actor` memainkannya dengan membaca tubuh pemain lewat antarmuka `Body`. Model, klip, dan suara tidak diubah.
- `Avatar` = satu tubuh beserta tunggangan dan peliharaan. Kelas yang sama menggambar pemain lain.
- Efek (`fx/spells.ts`) hidup di ruang render. Saat origin pindah, `shift` menggeser semuanya. Lingkaran dan retakan mengikuti bentuk tanah lewat `supportAt`.
- Pengali kecepatan (item, sepatu, tunggangan) hanya ada di `Player.haste`, `swift`, `spring`, `pace`; batas tertingginya `BOOST` dan `SPRING` di `movement.ts`, yang juga dipakai server.
- Menebang dan menambang: `ChunkManager.within` mencari pohon atau batu di depan hero, lima pukulan lalu beristirahat 150 detik.

## Q. Akun dan pertemuan pemain (Supabase)

`core/realm.ts` memanggil enam fungsi SQL. Kata sandi tidak pernah dikirim: client menurunkan kunci dengan PBKDF2 (600.000 putaran), database menyimpan bcrypt-nya. Token disimpan sebagai hash SHA-256 dan berlaku 90 hari.

`realm_save` tidak percaya pada client: emas dan EXP dibatasi oleh waktu bermain dan quest, harga serta hadiah ada di tabel `realm.prices` dan `realm.quests`, ganti hero dibayar di server. `tests/realm.test.mjs` memastikan angkanya sama dengan `game/journey.ts`; ubah keduanya bersamaan, dengan migrasi baru.

`realm_party` mempertemukan pemain yang login dan meneruskan surat WebRTC. Bila sambungan langsung gagal, posisi diteruskan lewat database dengan jeda. Jalur ini tidak memeriksa gerakan; untuk itu pakai server sendiri (bagian L). Bila alamat server diisi, pertemuan lewat akun dimatikan.

## R. Belum ada

Pertarungan dengan monster, dungeon ber-instance, dan pemulihan kata sandi. HP, MP, lapar, dan haus baru berupa tampilan. Kualitas belum diukur di ponsel sungguhan.

## Lobi, loading, dan dunia

Dua tahap yang tidak pernah berjalan bersamaan (`src/main.ts`):

1. **Lobi** (`LobbyManager`): hanya akun, hero yang dipilih, dan satu panggung (`Studio`) di depan gambar `ui/lobby.webp`. Kode dan berkas dunia belum diunduh.
2. **Loading** (`ui/loading.ts`): tirai sinematik. Semua geraknya hanya `transform` dan `opacity`, jadi tetap halus saat dunia dibangun. Panggung lobi dan hero lain dibebaskan dari memori.
3. **Dunia** (`WorldManager`, lewat `import()`): yang dekat diunduh lebih dulu (`Sites.reach` 500 m), sisanya menyusul sesudah tirai terbuka. Shader dikompilasi di balik tirai.

"Return to Lobby" menyimpan kemajuan lalu memuat ulang halaman, sehingga seluruh memori dunia kembali. Titik awal ada di `src/world/start.ts` (Jade Spirit Valley, dekat Sky Lake).

Model di `public/assets/models` dipadatkan dengan `tools/pack.mjs` (meshopt, jumlah segitiga sama): 44 MB menjadi 18 MB. Model hero dan hewan tidak disentuh.
