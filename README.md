# Aplikasi Manajemen Bisnis

Aplikasi web sederhana untuk mengelola **barang (persediaan)** dan **keuangan** usaha kecil–menengah.
Tanpa instalasi dan tanpa server: cukup buka `index.html` di browser. Data disimpan di browser (localStorage).

## Fitur

| Modul | Isi |
|---|---|
| **Dashboard** | Saldo kas, penjualan & laba bulan ini, nilai persediaan, grafik arus kas 6 bulan, peringatan stok menipis |
| **Data Barang** | Tambah/edit/hapus barang (SKU, kategori, satuan, harga beli/jual, margin, stok minimum), filter, export CSV |
| **Mutasi Stok** | Riwayat stok masuk/keluar, penyesuaian & stok opname |
| **Penjualan** | Faktur dengan banyak item, diskon, metode bayar, **lunas atau tempo (dengan DP & jatuh tempo)**; stok & kas otomatis; cetak faktur |
| **Pembelian** | Pembelian dari pemasok, lunas atau tempo; stok bertambah, harga modal dihitung rata-rata tertimbang |
| **Kas & Keuangan** | Catat pemasukan/pengeluaran lain (gaji, sewa, listrik, dll.), filter per kategori/tanggal, export CSV |
| **Piutang** | Tagihan ke pelanggan: sisa, jatuh tempo, umur piutang, rekap per pelanggan, terima pembayaran bertahap, piutang lain (kasbon, pinjaman, saldo awal) |
| **Utang** | Kewajiban ke pemasok/kreditur: sisa, jatuh tempo, umur utang, bayar bertahap, utang lain (pinjaman bank, saldo awal) |
| **Laporan** | Laba rugi (pendapatan, HPP, laba kotor, beban, laba bersih), ringkasan arus kas, posisi keuangan (kas, piutang, persediaan, utang, ekuitas), barang terlaris |
| **Pengaturan** | Profil bisnis, kategori keuangan, backup/restore JSON, data contoh, reset |

## Cara Pakai

1. Buka `index.html` di browser (Chrome, Edge, Firefox).
2. Untuk mencoba cepat: **Pengaturan → Isi Data Contoh**.
3. Untuk mulai sungguhan: isi **Profil Bisnis**, tambahkan **Data Barang**, lalu catat **Pembelian** dan **Penjualan**.
4. Lakukan **Backup** secara berkala (Pengaturan → Download Backup), karena data hanya tersimpan di browser tersebut.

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
