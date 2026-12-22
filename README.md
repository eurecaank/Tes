# Aplikasi Manajemen Bisnis

Aplikasi web sederhana untuk mengelola **barang (persediaan)** dan **keuangan** usaha kecil–menengah.
Tanpa instalasi dan tanpa server: cukup buka `index.html` di browser. Data disimpan di browser (localStorage).

## Fitur

| Modul | Isi |
|---|---|
| **Dashboard** | Saldo kas, penjualan & laba bulan ini, nilai persediaan, grafik arus kas 6 bulan, peringatan stok menipis |
| **Data Barang** | Tambah/edit/hapus barang (SKU, kategori, satuan, harga beli/jual, margin, stok minimum), filter, export CSV, **impor massal dari Excel/Google Sheets/CSV** dengan pratinjau |
| **Analisis Stok** | Perputaran persediaan, berapa hari stok bertahan, kelas ABC, status segera habis/normal/lambat/tidak laku, modal yang tertahan, sebaran nilai persediaan; promo atau pesan ulang langsung dari tabel, export CSV |
| **Pesanan Pembelian (Surat Pesanan)** | Pesan barang ke pemasok sebelum datang: cetak Surat Pesanan, kirim via WhatsApp, terima barang sebagian/seluruhnya lewat faktur pembelian, pantau yang terlambat; Rencana Belanja & Data Barang memperhitungkan barang yang sedang dipesan |
| **Kedaluwarsa (ED) per Batch** | Catat tanggal kedaluwarsa saat pembelian, daftar batch per gudang dengan status lewat/segera/aman, peringatan di dashboard, menu & kasir, buang stok kedaluwarsa, promo cuci stok sekali klik, transfer ikut memindahkan batch |
| **Label Harga & Barcode** | Cetak label harga (3 ukuran) dengan barcode EAN-13 / Code 128 di kertas A4 atau printer label; harga grosir & satuan besar, buat barcode internal untuk barang tanpa kode, cetak langsung dari faktur pembelian |
| **Aplikasi Offline (PWA)** | Bisa dipasang di HP/laptop seperti aplikasi biasa dan tetap jalan tanpa internet; penanda offline, permintaan penyimpanan permanen, info ukuran data, dan pengingat backup |
| **Member & Poin** | Daftar member dengan no. kartu, poin otomatis dari belanja di kasir, tukar poin jadi potongan, riwayat & koreksi poin, kartu member siap cetak, info poin via WhatsApp, pengingat ulang tahun |
| **Shift Kasir & Laci** | Buka shift dengan modal awal, catat uang diambil/ditambah ke laci, tutup shift dengan hitung uang per pecahan; selisih lebih/kurang otomatis, laporan shift thermal, dan riwayat shift per kasir |
| **Promo Otomatis** | Diskon % atau potongan Rp per barang/kategori, beli X gratis Y, dan diskon belanja minimal; bisa dijadwalkan per tanggal, hari, dan jam, atau memakai kode voucher. Diterapkan otomatis di kasir dan tercatat di struk serta laporan |
| **Rencana Belanja** | Usulan pembelian ulang otomatis dari stok minimum dan rata-rata penjualan (dikurangi retur); dikelompokkan per pemasok, lalu langsung jadi faktur pembelian, pesanan WhatsApp, atau daftar pesanan cetak |
| **Satuan Bertingkat** | Satu barang bisa dijual/dibeli per pcs, pak, dus, dll. dengan harga & barcode sendiri; stok tetap dalam satuan dasar dan dikonversi otomatis (kasir, faktur, retur, opname); stok ditampilkan juga dalam satuan besar (mis. 16 dus 18 pcs) |
| **Harga Grosir** | Harga bertingkat per barang (mis. ≥10 pcs Rp 3.300, ≥40 pcs Rp 3.100). Harga otomatis menyesuaikan jumlah di kasir & form penjualan, saran "+X lagi dapat harga grosir", tanda grosir & total hemat di keranjang, struk, dan struk WhatsApp |
| **Gudang** | Banyak gudang/toko/cabang: stok tiap barang dicatat per lokasi, nilai persediaan per gudang, matriks stok barang × gudang (klik angka untuk penyesuaian), gudang default & gudang kasir |
| **Transfer Stok** | Pindahkan barang antar gudang dengan nomor otomatis (TRF-YYYYMM-0001), cek stok di gudang asal, isi otomatis barang yang menipis di tujuan, cetak surat jalan, batalkan transfer |
| **Stok Opname** | Penghitungan fisik massal per gudang (semua barang atau per kategori), simpan draft & lanjutkan, input cepat dengan scan barcode (+1 per scan), filter belum dihitung/ada selisih, mode tanpa stok sistem, cetak lembar hitung & berita acara, selisih otomatis menyesuaikan stok dan masuk laba rugi |
| **Mutasi Stok** | Riwayat stok masuk/keluar per gudang, transfer, penyesuaian & stok opname |
| **Kasir (POS)** | Layar kasir cepat: klik barang atau scan barcode, ubah jumlah, diskon Rp/%, Tunai/QRIS/Transfer/Kartu, tombol uang pas & kembalian, struk thermal 58/80 mm, tahan transaksi, kirim struk via WhatsApp, rekap/tutup kasir harian, pintasan keyboard |
| **Penjualan** | Faktur dengan banyak item, diskon, metode bayar, **lunas atau tempo (dengan DP & jatuh tempo)**; stok & kas otomatis; cetak faktur |
| **Pembelian** | Pembelian dari pemasok, lunas atau tempo; stok bertambah, harga modal dihitung rata-rata tertimbang |
| **Retur** | Retur penjualan (barang kembali dari pelanggan) & retur pembelian (barang dikembalikan ke pemasok) per faktur/struk: cek sisa yang bisa diretur, nilai mengikuti diskon faktur, otomatis memotong sisa tagihan lalu sisanya dikembalikan sebagai uang, pilihan barang rusak (tidak masuk stok), cetak nota retur |
| **Kas & Keuangan** | Catat pemasukan/pengeluaran lain (gaji, sewa, listrik, dll.), filter per kategori/tanggal, export CSV |
| **Piutang** | Tagihan ke pelanggan: sisa, jatuh tempo, umur piutang, rekap per pelanggan, terima pembayaran bertahap, piutang lain (kasbon, pinjaman, saldo awal) |
| **Batas Kredit** | Batas piutang per pelanggan (atau batas default), info sisa limit langsung di form penjualan tempo, tolak atau beri peringatan jika terlampaui, opsi menolak tempo bagi pelanggan yang punya tagihan terlambat |
| **Surat Tagihan** | Surat resmi A4 per pelanggan: kop surat, nomor surat otomatis, rincian tagihan, jumlah terbilang, info rekening, tanda tangan; 3 tingkat (Tagihan, Pengingat Kedua, Peringatan Terakhir) yang disarankan otomatis dari riwayat; cetak satuan atau massal; simpan sebagai PDF |
| **Pengingat WhatsApp** | Ingatkan pelanggan per faktur atau massal (satu pesan per pelanggan berisi semua tagihannya), buku kontak WhatsApp, riwayat pengingat, ringkasan jatuh tempo harian ke WhatsApp pemilik, template pesan & info rekening bisa diatur |
| **Utang** | Kewajiban ke pemasok/kreditur: sisa, jatuh tempo, umur utang, bayar bertahap, utang lain (pinjaman bank, saldo awal) |
| **Laporan** | Laba rugi (pendapatan, HPP, laba kotor, beban, laba bersih), ringkasan arus kas, posisi keuangan (kas, piutang, persediaan, utang, ekuitas), grafik tren penjualan (harian/mingguan/bulanan, dibanding periode sebelumnya, pola per hari & jam ramai), analisis laba per barang / kategori / pelanggan / kasir dan barang tidak laku |
| **Pengguna & Hak Akses** | Login PIN per karyawan dengan 4 peran (Pemilik, Admin, Kasir, Staf Gudang), menu dibatasi sesuai peran, hanya Pemilik/Admin yang boleh menghapus data & melihat laba, setiap transaksi tercatat "dicatat oleh" (nama kasir tampil di struk), rekap kasir per kasir, log aktivitas, kunci otomatis, kode pemulihan PIN |
| **Pengaturan** | Profil bisnis & logo, tanda tangan/cap untuk surat, kategori keuangan, backup/restore JSON, data contoh, reset |

## Cara Pakai

1. Buka `index.html` di browser (Chrome, Edge, Firefox).
2. Untuk mencoba cepat: **Pengaturan → Isi Data Contoh**.
3. Untuk mulai sungguhan: isi **Profil Bisnis**, tambahkan **Data Barang**, lalu catat **Pembelian** dan **Penjualan**.
4. Lakukan **Backup** secara berkala (Pengaturan → Download Backup), karena data hanya tersimpan di browser tersebut.

## Pengguna & Hak Akses

Tanpa pengguna, aplikasi terbuka seperti biasa. Untuk mengaktifkan login:

1. **Pengaturan → Pengguna & Hak Akses**: isi nama dan PIN Anda (4–6 angka), lalu klik **Aktifkan Login Pengguna**.
2. **Catat kode pemulihan** yang muncul. Kode ini satu-satunya cara membuka aplikasi jika Pemilik lupa PIN.
3. Tambahkan karyawan dengan **+ Tambah Pengguna** dan pilih perannya:

| Peran | Akses |
|---|---|
| Pemilik | Semua menu, kelola pengguna, backup/pulihkan, data contoh, reset |
| Admin | Semua menu & pengaturan, kecuali kelola pengguna dan backup/reset |
| Kasir | Kasir (POS), Penjualan, Retur, Piutang. Tidak melihat laba, tidak bisa menghapus |
| Staf Gudang | Data Barang, Gudang, Transfer, Opname, Mutasi, Pembelian, Retur. Tidak bisa menghapus |

- Setiap tab browser harus masuk dengan PIN. Klik 🔒 di pojok kiri bawah untuk mengunci saat berganti kasir; klik nama Anda untuk mengganti PIN.
- Atur **kunci otomatis** (5 menit–1 jam tanpa aktivitas). Keranjang kasir tetap tersimpan saat terkunci.
- Faktur, pembayaran, transaksi kas, retur, transfer, dan opname mencatat nama pengguna. Struk menampilkan nama kasir, dan **Rekap Kasir** bisa difilter per kasir (kasir hanya melihat rekap miliknya).
- **Log Aktivitas** mencatat masuk/keluar, PIN salah, semua penghapusan/pembatalan, perubahan pengguna, dan pemulihan backup.
- Setelah 5 kali PIN salah, layar kunci menunggu 30 detik.

> Catatan: login ini membatasi akses karyawan di perangkat bersama. Data tetap tersimpan di browser, sehingga orang yang paham teknis dan menguasai perangkat tetap bisa membuka datanya. Lakukan backup berkala.

## Impor Barang dari Excel / CSV

1. **Data Barang → ⬆ Impor**. Klik *Unduh template* jika perlu contoh.
2. Di Excel atau Google Sheets, blok tabel **beserta baris judulnya**, salin (Ctrl+C), lalu tempel di kotak impor. Bisa juga memilih file CSV.
   - Pemisah koma, titik-koma (CSV Excel Indonesia), atau Tab terdeteksi otomatis.
   - File `.xlsx` cukup disalin-tempel, atau disimpan dulu sebagai CSV.
3. Judul kolom dikenali otomatis, urutannya bebas: `SKU/Kode`, `Nama`, `Kategori`, `Satuan`, `Harga Beli/Modal`, `Harga Jual`, `Stok`, `Stok Minimum`, `Barcode`, `Harga Grosir`, serta `Stok <nama gudang>`.
   - Angka boleh ditulis `Rp 3.500`, `3.500`, `3500`, atau `14.500,50`.
   - Harga grosir ditulis `10=3300; 40=3100`.
4. Periksa **pratinjau**. Setiap baris berstatus *Baru*, *Perbarui*, *Lewati*, atau *Error*, lengkap dengan alasannya. Baris error tidak ikut diimpor.
5. Aturan pencocokan:
   - Barang dicocokkan lewat SKU, atau lewat nama jika SKU kosong.
   - Barang yang sudah ada bisa **diperbarui** (hanya sel yang diisi yang mengubah data) atau **dilewati**.
   - SKU kosong untuk barang baru dibuat otomatis.
6. **Stok** hanya dipakai sebagai stok awal barang baru, dan masuk ke gudang yang dipilih atau ke kolom stok per gudang. Untuk barang yang sudah ada, ubah stok lewat **Stok Opname** supaya selisihnya tercatat.
7. File hasil **Export CSV** bisa diedit lalu diimpor kembali. Cara ini praktis untuk mengubah banyak harga sekaligus.

## Tren Penjualan

Ada di **Laporan**, mengikuti periode yang dipilih.

**Ringkasan angka:**
- Pendapatan bersih, dibandingkan dengan periode sebelumnya yang sama panjang (▲ naik / ▼ turun).
- Laba kotor dan margin.
- Jumlah transaksi dan rata-rata per transaksi.
- Rata-rata per hari.
- Hari, minggu, atau bulan terbaik.

**Grafik garis Pendapatan & Laba kotor:**
- Pengelompokan harian, mingguan, atau bulanan. Otomatis menyesuaikan panjang periode, dan bisa diganti.
- Arahkan kursor (atau fokus lalu tekan ← →) untuk melihat angka tiap titik.
- Tombol **▦ Tabel** menampilkan angkanya dalam tabel.

**Pola penjualan:**
- **Rata-rata pendapatan per hari** (Senin–Minggu), untuk melihat hari paling ramai.
- **Jam ramai**, untuk mengatur jadwal kasir atau promo happy hour.

Angkanya sudah bersih dari diskon, promo, dan retur, jadi totalnya sama dengan laporan laba rugi.

## Analisis Stok (Perputaran & Kelas ABC)

Buka **Barang → 📊 Analisis Stok**. Pilih acuan penjualan 30–365 hari terakhir, dan gudang jika ada lebih dari satu.

Ringkasan di atas:
- **Nilai persediaan** — nilai stok saat ini dengan harga modal.
- **Modal tertahan** — nilai stok barang yang lambat atau tidak laku.
- **Rata-rata stok bertahan** dan **perputaran per tahun** untuk seluruh persediaan.
- **Barang kelas A** — barang yang bersama-sama menyumbang 80% penjualan. Jaga agar tidak habis.

Kolom per barang:
- **Stok cukup** = stok ÷ rata-rata terjual per hari.
- **Perputaran** = berapa kali stok sebesar sekarang habis dalam setahun.
- **Terakhir terjual**.

Status barang:
- **Segera habis** — stok cukup ≤ 14 hari.
- **Normal**.
- **Lambat** — stok cukup lebih dari 90 hari. Batasnya bisa diubah.
- **Tidak laku** — tidak terjual sama sekali dalam periode acuan.
- **Habis**.

Klik kotak warna di bagian **Sebaran Nilai Persediaan** untuk menyaring status itu.

Tindakan dari tabel:
- **🏷 Promo** untuk barang lambat dan tidak laku.
- **📝 Pesan** untuk barang yang segera habis atau habis. Jumlah pesanan diusulkan dari kecepatan jual, sesuai acuan Rencana Belanja, dikurangi barang yang sedang dipesan.

Semua data bisa diekspor ke CSV.

## Pesanan Pembelian (Surat Pesanan)

Alurnya: **pesan → kirim ke pemasok → terima barang**. Stok baru bertambah saat barang diterima.

1. Buat pesanan dengan salah satu cara:
   - **Pesanan Pembelian → + Pesanan Baru**.
   - **Rencana Belanja → 📝 Buat Pesanan** pada kelompok pemasok. Barang, jumlah, dan perkiraan harga terisi otomatis.
2. Isi pemasok, perkiraan tanggal datang, gudang tujuan, dan barang. Setiap baris bisa memakai satuan besar (mis. dus).
3. Kirim ke pemasok:
   - **🖨 Cetak** mencetak Surat Pesanan berkop, nomor `SP-…`, dengan kolom tanda tangan.
   - **📱 Kirim WA** mengirim daftar pesanan; nomor WhatsApp pemasok disimpan untuk pesanan berikutnya.
4. Saat barang datang, klik **📦 Terima Barang**.
   - Form pembelian terbuka berisi sisa pesanan. Sesuaikan jumlah dan harga dengan barang yang benar-benar datang, isi ED bila perlu, lalu simpan.
   - Barang yang datang sebagian membuat status **Diterima sebagian**. Sisanya bisa diterima lewat faktur berikutnya.
   - Jika sisa tidak akan dikirim, pilih **Tutup sisa**.

Status pesanan dihitung otomatis dari faktur penerimaan:
- **Dipesan**, **Diterima sebagian**, atau **Selesai**.
- **Ditutup** atau **Dibatalkan** jika diakhiri manual.
- Menghapus faktur penerimaan otomatis mengembalikan sisa pesanan.
- Pesanan yang lewat perkiraan tanggal datang ditandai **terlambat**, dan jumlahnya muncul di menu.

Barang yang sedang dipesan:
- Ditampilkan sebagai **+N dipesan** di Data Barang dan Rencana Belanja.
- Usulan Rencana Belanja dikurangi jumlah itu agar tidak memesan dua kali.

## Tanggal Kedaluwarsa (ED)

1. Aktifkan pelacakan di **Data Barang → Edit → Lacak tanggal kedaluwarsa (ED)**. Pada barang baru, bisa langsung diisi ED stok awal.
2. Saat mencatat **Pembelian**, kolom **ED** muncul di bawah nama barang. Jika ED barang yang dilacak lupa diisi, aplikasi minta konfirmasi dulu.
3. Stok lama yang belum punya tanggal: buka **Kedaluwarsa → + Catat ED** (atau tombol **Catat ED** pada baris "Belum ada ED"). Isi tanggal dan jumlahnya.

Menu **⏳ Kedaluwarsa** menampilkan setiap batch per gudang dengan statusnya:
- **Lewat** (merah) — sudah kedaluwarsa.
- **Segera** (kuning) — ED tinggal ≤ 30 hari. Batas hari bisa diubah di halaman ini.
- **Aman** (hijau).

Tindakan per batch:
- **🏷 Promo** membuka form promo diskon untuk barang itu, berlaku sampai tanggal ED-nya.
- **Buang** mengeluarkan stok dari batch itu dan mencatatnya di Mutasi Stok sebagai penyesuaian keluar.
- **Ubah** memperbaiki tanggal ED atau menghapus catatan ED.

Peringatan muncul di beberapa tempat:
- Dashboard dan angka merah di menu Kedaluwarsa.
- **ED terdekat** di Data Barang.
- Di kasir, saat barang yang punya stok kedaluwarsa dimasukkan ke keranjang.

Cara menghitung sisa: aplikasi menganggap barang dengan ED paling dekat **keluar lebih dulu (FEFO)**. Karena itu penjualan, retur, dan stok opname tidak perlu memilih batch. Sisa tiap batch dihitung dari stok yang ada. Transfer antar gudang memindahkan batch yang ED-nya paling dekat, dan membatalkan transfer mengembalikannya.

## Cetak Label Harga & Barcode

1. Buka **Data Barang → 🏷 Label**.
2. Isi jumlah label per barang (tombol −/+), atau pakai **+1 semua** / **= stok** (jumlah label = stok, dalam satuan baris itu). Setiap satuan besar (mis. dus) punya baris sendiri dengan harga dan barcodenya.
3. Pilih ukuran label:
   - **Kecil 38×25 mm** — label tempel di kemasan.
   - **Sedang 50×30 mm** — ukuran umum printer label.
   - **Label rak 70×38 mm** — untuk tepi rak, harga lebih besar.
4. Pilih kertas: **A4** (label diberi garis potong, jumlah per lembar dihitung otomatis) atau **Printer label / roll** (satu label per halaman, ukuran halaman sama dengan label).
5. Centang isi label: barcode, harga grosir, nama toko, tanggal cetak. Pilihan terakhir diingat.
6. Klik **🖨 Cetak**.

Barcode yang dicetak:
- Barcode pabrik 13 digit yang valid → **EAN-13**.
- Kode lain (barcode lain atau SKU) → **Code 128**.
- Satuan besar memakai barcode satuannya sendiri.
- Barang atau satuan yang belum punya kode bisa dibuatkan lewat tombol **Buat barcode untuk N baris**. Kodenya EAN-13 internal berawalan `20`, disimpan di data barang, dan langsung bisa di-scan di kasir.
- Jika kodenya terlalu panjang untuk ukuran label, muncul peringatan agar memilih label yang lebih besar, karena garisnya jadi terlalu rapat untuk scanner.

Setelah barang datang, buka faktur pembelian dan klik **🏷 Label**. Daftar label langsung terisi: satu label per satuan dasar yang diterima (mis. 2 dus isi 24 = 48 label pcs).

## Pasang sebagai Aplikasi & Mode Offline

Aplikasi ini adalah *Progressive Web App*: setelah dibuka lewat alamat web **https** (mis. GitHub Pages), aplikasi bisa dipasang dan tetap jalan tanpa internet.

1. **Cara memasang:**
   - **Android / Chrome / Edge:** klik **📲 Pasang Aplikasi** di bawah menu samping, atau menu browser ⋮ → *Instal aplikasi*.
   - **iPhone / iPad:** buka di Safari → tombol **Bagikan (⬆)** → *Tambah ke Layar Utama*.
2. Setelah dibuka sekali saat online, aplikasi tersimpan di perangkat dan bisa dibuka **tanpa internet**. Kasir, stok, dan keuangan tetap bisa dipakai.
   - Label **● Offline** muncul di atas saat tidak ada internet.
   - Saat online kembali, aplikasi otomatis mengambil versi terbaru.
3. **Pengaturan → Aplikasi & Penyimpanan** menampilkan:
   - status pemasangan dan kesiapan offline
   - apakah browser menjamin data tidak dihapus otomatis
   - ukuran data (batas browser ± 5 MB)
   - tanggal backup terakhir
4. **Data hanya tersimpan di perangkat itu.** Dashboard mengingatkan pemilik bila data belum di-backup lebih dari 7 hari. Untuk memindahkan data antar-perangkat, pakai **Download Backup** lalu **Pulihkan dari Backup**.

> Jika file `index.html` dibuka langsung dari folder (alamatnya `file://`), aplikasi tetap berjalan, tetapi fitur pasang dan offline tidak aktif. Kedua fitur itu butuh alamat web http(s).

## Member & Poin Pelanggan

1. **Atur program poin** di **Transaksi → 👑 Member** (hanya pemilik/admin):
   - Dapat 1 poin tiap belanja Rp X (default Rp 10.000).
   - Nilai 1 poin = Rp Y (default Rp 100, setara cashback 1%).
   - Minimal poin yang boleh ditukar.
   - Persentase maksimal belanja yang boleh dibayar dengan poin.
2. **Daftarkan member** (+ Member): nama, no. WhatsApp, dan tanggal lahir (opsional). No. kartu dibuat otomatis (M00001) atau bisa diisi sendiri, mis. nomor kartu fisik. Kasir juga bisa mendaftarkan member, langsung dari layar kasir (**+ Daftar**).
3. **Di kasir:**
   - Ketik atau scan no. kartu atau no. WA member di kolom 👑, lalu tekan Enter.
   - Saldo poin langsung tampil, beserta poin yang akan didapat dari transaksi itu.
   - Isi jumlah poin yang ditukar, atau klik **Maks**. Potongannya langsung mengurangi total.
4. **Perhitungan poin:**
   - Poin dihitung dari total yang **dibayar**, setelah promo, diskon, dan tukar poin.
   - Tukar poin dicatat sebagai potongan harga, sehingga mengurangi pendapatan di laporan.
   - Struk menampilkan poin yang didapat, poin yang ditukar, dan saldo poin.
5. **Retur dan pembatalan:**
   - **Retur** menarik kembali poin sebanding nilai barang yang diretur.
   - **Membatalkan retur atau menghapus faktur** mengembalikan saldo poin seperti semula.
6. **Detail member:**
   - Kartu member (ukuran kartu ATM) yang bisa dicetak.
   - Riwayat poin.
   - **Koreksi poin**, wajib dengan alasan (pemilik/admin).
   - Kirim info saldo poin via WhatsApp.
7. Halaman Member juga menampilkan:
   - Poin beredar (kewajiban toko).
   - Belanja member bulan ini.
   - Daftar member yang **berulang tahun bulan ini**, untuk ucapan atau promo.

## Shift Kasir & Hitung Uang Laci

1. **Buka shift.** Di Kasir, klik **▶ Buka Shift** dan isi modal awal di laci (uang kembalian). Kalau shift sebelumnya menyisakan uang di laci, jumlahnya terisi otomatis.
   - Di **Pengaturan → Struk**, centang *Wajib buka shift* agar kasir tidak bisa menerima pembayaran sebelum shift dibuka.
2. **Selama shift:** semua transaksi kas hari itu oleh kasir tersebut ikut dihitung, yaitu:
   - penjualan
   - pelunasan piutang
   - uang retur
   - pengeluaran tunai di Kas & Keuangan
3. **Laci (💵):** catat uang yang **diambil** dari laci (mis. setor ke pemilik/brankas) atau **ditambah** ke laci (mis. tukar uang kecil). Ini hanya perpindahan uang, jadi tidak dihitung sebagai pemasukan atau pengeluaran.
4. **Tutup shift (🟢 Shift → Tutup Shift Saya):**
   - Hitung uang per pecahan (Rp 100.000 sampai koin 100), atau isi totalnya langsung.
   - Aplikasi menampilkan uang yang **seharusnya** ada, hasil hitung, dan **selisih** (Pas / Lebih / Kurang).
   - Kalau ada selisih, catatan wajib diisi. Selisih bisa langsung dicatat ke Kas & Keuangan (kategori *Selisih Kas*) agar saldo kas sesuai uang yang ada.
   - Isi uang yang **disisakan** untuk shift berikutnya; sisanya tercatat sebagai **disetor**.
   - Pembayaran non-tunai (QRIS/Transfer/Kartu) ditampilkan untuk dicocokkan dengan mesin EDC atau aplikasi.
5. Laporan shift dicetak di kertas thermal, lengkap dengan rincian pecahan dan tanda tangan kasir & supervisor.
6. **Riwayat shift:**
   - Pemilik/admin melihat shift semua kasir dan bisa menutup shift kasir lain.
   - Kasir hanya melihat shift miliknya.

## Promo Otomatis (Kasir)

Buka **Transaksi → 🏷️ Promo → + Promo**.

**Jenis promo:**
- **Diskon % barang:** mis. 10% untuk kategori *Minuman*.
- **Potongan harga barang:** Rp per satuan dasar. Untuk dus, potongannya dikali isi dus.
- **Beli X gratis Y:** barang yang sama, dibeli dalam satuan dasar. Mis. beli 2 gratis 1: dari 3 pcs, 1 pcs gratis.
- **Diskon belanja minimal:** mis. belanja ≥ Rp 100.000 diskon 10% dengan potongan maksimal Rp 10.000.

**Pengaturan lain:**
- **Berlaku untuk:** semua barang, kategori tertentu, atau barang tertentu.
- **Jadwal:** tanggal mulai dan selesai, hari tertentu (mis. Jumat saja), dan jam (*happy hour*, boleh lewat tengah malam).
- **Kode voucher (opsional):** promo baru berlaku setelah kasir memasukkan kodenya di kolom *Kode promo*.
- **Peringatan modal:** form memberi tahu kalau ada barang yang akan terjual di bawah harga modal.

**Cara hitungnya di kasir:**
- Tiap baris mendapat **satu** promo barang yang paling menguntungkan pembeli.
- Promo barang tidak digabung dengan harga grosir; yang lebih murah yang dipakai.
- Promo belanja minimal dihitung setelah promo barang. Diskon manual dihitung paling akhir.
- Kasir menampilkan saran seperti *"Belanja Rp 16.000 lagi → diskon …"*.
- Barang yang sedang promo diberi label 🏷 di daftar barang.

**Pencatatan:**
- Struk, faktur, dan pesan WA mencantumkan nama dan nilai tiap promo, serta "Anda hemat promo".
- Halaman Promo menampilkan berapa kali tiap promo dipakai dan total potongannya bulan ini.
- Retur memakai harga setelah promo, jadi uang yang dikembalikan sesuai yang dibayar.
- Analisis laba menghitung potongan promo di barang yang bersangkutan.
- Promo hanya berlaku di **Kasir (POS)**. Form Penjualan biasa tetap memakai diskon manual.

## Analisis Penjualan & Laba

Ada di **Laporan**, di bawah laba rugi, dan mengikuti periode yang dipilih.

**Tab yang tersedia:**
- **Per Barang:** jumlah terjual, transaksi, pendapatan, HPP, laba kotor, margin, dan porsi laba. Barang yang dijual di bawah modal diberi tanda **rugi**.
- **Per Kategori:** klik nama kategori untuk melihat barang-barang di dalamnya.
- **Per Pelanggan** dan **Per Kasir:** jumlah transaksi, rata-rata belanja, laba, dan tanggal transaksi terakhir. Tab Per Kasir muncul kalau login pengguna dipakai.
- **Tidak Laku:** barang yang masih ada stoknya tapi tidak terjual sama sekali pada periode ini. Ditampilkan nilai modal yang tertahan dan kapan terakhir terjual.

**Cara angka dihitung:**
- Pendapatan sudah dipotong diskon faktur (dibagi sesuai nilai tiap baris) dan retur penjualan.
- Karena itu, totalnya selalu sama dengan *Laba Kotor* di laporan laba rugi.

**Fitur lain:** bisa dicari, diurutkan (laba, pendapatan, margin, jumlah, nama), dan di-export ke CSV.

## Rencana Belanja (Pembelian Ulang)

Buka **Barang → Rencana Belanja** (angka merah di menu = jumlah barang di bawah stok minimum).

1. **Cara usulan dihitung:**
   - Kebutuhan = stok minimum + rata-rata terjual per hari × *stok cukup untuk N hari* − stok sekarang.
   - Rata-rata diambil dari penjualan bersih (dikurangi retur) pada periode acuan: 7/14/30/60/90 hari.
   - Barang yang belum pernah terjual diisi hingga 2× stok minimum.
2. Yang tampil: barang di bawah minimum, atau yang diperkirakan habis sebelum N hari. Centang **Tampilkan juga yang belum mendesak** untuk melihat usulan lainnya.
3. **Satuan beli:**
   - Kalau barang punya satuan besar (dus/pak), usulan otomatis dibulatkan ke satuan itu.
   - Jumlah, satuan, dan centang bisa diubah. **Hitung ulang** membuang perubahan tersebut.
4. **Pemasok:**
   - Diambil dari faktur pembelian terakhir.
   - Bisa diganti, dan pilihannya disimpan per barang.
   - Perkiraan biaya memakai harga beli terakhir per satuan.
5. **Pesanan per Pemasok** (di bawah tabel), tersedia tiga aksi:
   - **Buat Pembelian** membuka form pembelian yang sudah terisi.
   - **Pesan via WA** mengirim daftar pesanan ke WhatsApp pemasok. Nomornya disimpan untuk pesanan berikutnya.
   - **Cetak** membuat lembar *Daftar Pesanan Barang*.
6. Kalau ada beberapa gudang, pilih gudang untuk menghitung kebutuhan per gudang. Form pembelian akan memasukkan barang ke gudang tersebut.

## Satuan Bertingkat (pcs / pak / dus)

1. **Data Barang → Edit**. *Satuan* di atas adalah **satuan dasar** (satuan terkecil, mis. pcs), dan stok selalu dihitung dalam satuan ini.
2. Di bagian **Satuan Lain**, klik **+ Satuan** lalu isi nama (mis. *dus*), isi per satuan (mis. *40* pcs), harga jual per dus (kosong = 40 × harga eceran), dan barcode dus (opsional).
3. **Kasir**:
   - Klik **+dus** di kartu barang, atau scan barcode dus.
   - Satuan bisa diganti lewat pilihan satuan di keranjang.
   - Stok dicek dalam satuan dasar, misalnya 2 dus = 80 pcs.
4. **Penjualan/Pembelian**:
   - Pilih satuan di setiap baris.
   - Harga otomatis mengikuti satuannya: harga dus untuk penjualan, harga modal × isi untuk pembelian.
   - Membeli per dus otomatis memperbarui harga modal rata-rata per pcs.
5. Retur mengikuti satuan di faktur asal. Scan barcode dus saat **Stok Opname** menambah hitungan sebanyak isinya.
6. Harga grosir bertingkat berlaku untuk satuan dasar. Satuan besar memakai harganya sendiri.
7. Daftar barang menampilkan stok dalam satuan besar juga (mis. *658 pcs = 16 dus 18 pcs*). Mutasi stok dicatat dalam satuan dasar beserta keterangan satuan aslinya.

## Harga Grosir

1. **Data Barang → Edit** → bagian **Harga Grosir** → **+ Tingkat**. Isi jumlah minimum dan harga per satuan, misalnya *Beli ≥ 10 pcs, harga 3.300*.
   - Setiap tingkat harus lebih murah dari harga eceran dan dari tingkat sebelumnya.
   - Aplikasi memperingatkan jika harga grosir di bawah harga modal.
2. **Kasir**:
   - Harga di keranjang otomatis berubah saat jumlah mencapai batas.
   - Keranjang menampilkan saran seperti *+2 lagi → Rp 3.300/pcs* dan total **Hemat harga grosir**.
   - Struk menandai baris grosir dan menampilkan total hemat.
3. **Form Penjualan**:
   - Harga terisi otomatis sesuai jumlah.
   - Jika harga diubah manual, harga itu dipertahankan. Klik *pakai harga otomatis* untuk kembali ke harga eceran/grosir.
4. Harga grosir berlaku untuk seluruh jumlah di baris itu (bukan hanya kelebihannya), dan dihitung per barang.

## Cara Pakai Gudang & Transfer Stok

1. Buka **Gudang** → **+ Tambah Gudang** (mis. *Toko Depan*, *Cabang 2*). Data lama otomatis masuk ke *Gudang Utama*.
2. Selama hanya ada satu gudang, pilihan gudang disembunyikan agar tampilan tetap sederhana.
3. **Pembelian** memilih gudang tujuan (default: gudang default), **Penjualan** memilih gudang asal. Stok diperiksa per gudang.
4. **Kasir (POS)** menjual dari *gudang kasir* yang dipilih di layar kasir (tidak bisa diganti saat keranjang berisi). Transaksi yang ditahan terikat ke gudangnya.
5. **Transfer Stok** → **+ Transfer Baru**: pilih gudang asal & tujuan, tambah barang (atau ⚡ isi barang yang menipis di tujuan), simpan, lalu cetak **surat jalan** untuk ditandatangani pengirim, pembawa, dan penerima.
6. Transfer bisa dihapus selama stok di gudang tujuan belum terpakai. Gudang hanya bisa dihapus jika stoknya sudah kosong.

Catatan: stok minimum berlaku untuk total semua gudang. Transfer tidak memengaruhi kas maupun laba rugi.

## Cara Stok Opname

1. Buka **Stok Opname** → **+ Opname Baru**. Pilih gudang, tanggal, dan cakupan (semua barang atau satu kategori).
2. Opsional: klik **🖨** untuk mencetak lembar hitung (disarankan *tanpa stok sistem*), lalu bawa ke gudang.
3. Isi jumlah fisik di layar hitung: ketik, atau scan barcode/SKU (tiap scan menambah 1). Klik **Simpan Draft** untuk melanjutkan nanti. Kasir tetap boleh berjualan selama penghitungan.
4. **Selesaikan Opname**: selisih (fisik − stok sistem saat sesi dibuat) ditambahkan ke stok terkini, jadi penjualan selama penghitungan tetap terhitung. Barang yang tidak diisi tidak diubah.
5. Nilai selisih (selisih × harga pokok) masuk laporan laba rugi sebagai **Selisih Stok**. Penyesuaian satuan dari Data Barang/Gudang juga dicatat di sana.
6. Cetak **Berita Acara** atau export CSV. Opname yang sudah selesai bisa dibatalkan selama stok tambahannya belum terpakai.

## Cara Kerja Retur

1. Buka **Retur** → **↩ Retur Penjualan** / **↩ Retur Pembelian**, lalu ketik atau scan nomor faktur/struk. Bisa juga lewat tombol **↩ Retur** di detail faktur.
2. Isi jumlah per barang. Batasnya jumlah di faktur dikurangi retur sebelumnya. Harga retur mengikuti diskon faktur secara proporsional.
3. Penyelesaian otomatis:
   - nilai retur **memotong sisa tagihan** faktur (piutang/utang berkurang);
   - jika faktur sudah lunas, kelebihannya dicatat sebagai **uang kembali** (Tunai/Transfer/QRIS/Kartu) di Kas & Keuangan.
4. Retur penjualan: barang baik kembali ke stok gudang yang dipilih. Hapus centang *kondisi baik* untuk barang rusak, agar stok tidak bertambah dan nilainya tercatat sebagai kerugian.
5. Retur pembelian: stok keluar dari gudang faktur pembelian, dan harga modal rata-rata sisa stok disesuaikan.
6. Laporan laba rugi menampilkan *Penjualan − Retur Penjualan = Pendapatan Bersih*. Rekap kasir mengurangi uang laci dengan uang retur tunai.
7. Retur bisa dibatalkan (dihapus) selama stok hasil retur belum terpakai. Faktur yang punya retur tidak bisa dihapus sebelum returnya dihapus.

## Cara Kerja Pengingat WhatsApp

Aplikasi tidak mengirim pesan sendiri (tidak ada server). Saat Anda klik **📱 WA / Kirim**, WhatsApp (aplikasi atau WhatsApp Web) terbuka lewat tautan resmi `wa.me` dengan pesan yang sudah terisi; tinggal tekan **Kirim**. Nomor bisa ditulis `0812...`, `+62812...`, atau `812...` dan otomatis diubah ke format internasional.

Kode yang bisa dipakai di template: `{nama}`, `{bisnis}`, `{rincian}`, `{total_sisa}`, `{no}`, `{jatuh_tempo}`, `{info_bayar}`, `{telepon}`.

## Cara Pakai Kasir (POS)

- Buka menu **Kasir (POS)**. Klik barang, atau arahkan scanner barcode ke kotak pencarian (scanner USB/Bluetooth biasa mengetik kode lalu Enter). Barcode diisi di Data Barang; SKU juga bisa di-scan/diketik.
- Pintasan: **F2** cari/scan, **F4** uang diterima, **F9** bayar, **F8** tahan, **F7** daftar ditahan, **Enter** cetak struk, **Esc** transaksi baru.
- **Tahan transaksi** (⏸ Tahan / F8): simpan keranjang sementara (beri penanda, mis. "Ibu baju merah") untuk melayani pembeli lain. Stok barangnya dipesan sehingga tidak terjual ke pembeli lain. Lanjutkan lewat **⏸ Ditahan** (F7); jika keranjang sedang berisi, keranjang itu otomatis ditahan. Jumlah disesuaikan otomatis bila stok berubah.
- Diskon bisa ditulis `5000` atau `10%`. Penjualan kasir tercatat sama seperti penjualan biasa (stok, kas, laporan).
- Keranjang tersimpan otomatis, jadi tidak hilang bila halaman tertutup.
- **📋 Rekap** menampilkan dan mencetak rekap harian: jumlah transaksi, omzet, uang masuk per metode, dan barang terjual.
- Penjualan tempo tetap lewat menu **Penjualan** (dengan cek batas kredit).

### Printer Thermal

- Atur lebar kertas (58/80 mm), logo, dan catatan kaki di **Pengaturan → Kasir & Struk**, lalu klik **Cetak Struk Uji**.
- Di jendela cetak: pilih printer thermal dan set **Margin: Tidak ada**. Ukuran halaman otomatis mengikuti panjang struk.
- Centang **Langsung buka jendela cetak setelah pembayaran** agar lebih cepat. Untuk cetak tanpa jendela dialog sama sekali, jalankan Chrome dengan opsi `--kiosk-printing`.

## Cara Cetak Surat Tagihan

- Satu pelanggan: tombol **🖨** di Rekap per Pelanggan (halaman Piutang) atau **🖨 Surat Tagihan** di detail faktur. Pilih tagihan, jenis surat, batas waktu bayar, lalu lihat pratinjaunya.
- Banyak pelanggan: **Piutang → 🖨 Surat Tagihan**; setiap pelanggan dicetak di halaman terpisah.
- Untuk PDF, pilih tujuan cetak **Simpan sebagai PDF** di jendela cetak browser.
- Isi kota, nama penanda tangan, jabatan, dan batas waktu default di **Pengaturan → Surat Tagihan**.
- Unggah **logo** (Pengaturan → Profil Bisnis) agar tampil di kop surat, faktur, dan sidebar; unggah **foto tanda tangan/cap** (Pengaturan → Surat Tagihan) agar surat bisa langsung dikirim sebagai PDF. Latar putih foto tanda tangan dihapus otomatis dan gambar diperkecil agar hemat penyimpanan.

## Cara Kerja Batas Kredit

- **Terpakai** = total sisa piutang pelanggan yang belum lunas (dari faktur tempo dan piutang lain atas nama yang sama). Setiap pembayaran otomatis membebaskan limit.
- Atur per pelanggan di **Piutang → Pelanggan & Limit**: kosong = ikut batas default, `0` = tidak boleh tempo, angka lain = batas dalam Rupiah.
- Atur batas default dan kebijakan (tolak / peringatan, cek tagihan terlambat) di **Pengaturan → Kebijakan Kredit Pelanggan**.
- Hanya penjualan tempo yang dicek; penjualan tunai dan DP yang menutup seluruh tagihan selalu boleh.

## Catatan Akuntansi

- Pembelian barang masuk ke persediaan; biayanya baru diakui sebagai **HPP** saat barang terjual.
- Harga beli barang diperbarui dengan metode **rata-rata tertimbang** setiap pembelian.
- "Modal Masuk" dan "Prive / Tarik Modal" memengaruhi kas tetapi tidak termasuk laba rugi.
- Menghapus faktur akan mengembalikan stok dan menghapus semua transaksi kas/pembayaran terkait.
- Penjualan/pembelian **tempo** diakui di laba rugi saat faktur dibuat; kas hanya bertambah/berkurang sebesar uang yang benar-benar dibayar (DP dan cicilan).
- Pinjaman (utang/piutang lain) memengaruhi kas tetapi tidak termasuk laba rugi.
- Data dari versi sebelumnya otomatis dianggap lunas.

## Struktur

```
index.html      halaman utama
css/style.css   tampilan
js/app.js       seluruh logika aplikasi
```
