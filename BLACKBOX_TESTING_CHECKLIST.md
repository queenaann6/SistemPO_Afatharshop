# Checklist Pengujian Black-Box — Sistem PO Afatharshop

Dokumen ini berisi daftar skenario pengujian **Black-Box Testing** (fungsional, validasi input, batasan/boundary, dan kontrol akses antar-peran) untuk aplikasi **Sistem Informasi Penjualan Pre-Order Afatharshop** (Frontend React + Backend Laravel API).

---

## 1. Informasi & Panduan Pengujian

| Item | Keterangan |
| :--- | :--- |
| **Nama Sistem** | Sistem PO Afatharshop |
| **Tanggal Pengujian** | `____ / ____ / 2026` |
| **Penguji (Tester)** | `____________________` |
| **Versi / Commit** | `____________________` |
| **Lingkungan Uji** | Local / Staging / Production |

### Petunjuk Pengisian Status
- Centang kotak `[x]` pada kolom **Status** bila pengujian **PASS** (hasil aktual sesuai dengan hasil yang diharapkan).
- Jika **FAIL**, biarkan `[ ]`, tulis **FAIL** dan ringkasan temuan pada kolom **Catatan / Hasil Aktual**.

### Akun Uji Bawaan (Seeder)
> Gunakan akun uji sesuai peran untuk menguji skenario otorisasi dan alur end-to-end:

| Peran / Grup | Level | Email | Catatan |
| :--- | :--- | :--- | :--- |
| **Mitra** | `DB All` | `afatharshop@afatharshop.com` | Saldo deposit awal seeded |
| **Mitra** | `Sub DB` | `rina.kartika@gmail.com` | Aktif |
| **Mitra** | `Reseller` | `dewi.lestari@gmail.com` | Aktif |
| **Mitra (Nonaktif)** | `Agen` | `ayu.puspita@gmail.com` | `is_active = false` (untuk uji blokir login) |
| **Admin Purchasing** | `Marketing` | `marketing@afatharshop.com` | Panel Admin Purchasing |
| **Admin Finance** | `Finance` | `finance@afatharshop.com` | Panel Admin Finance |
| **Owner** | `Owner` | `owner@afatharshop.com` | Panel Owner / Direksi |

---

## 2. Modul 1 — Autentikasi & Manajemen Sesi

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-AUTH-01** | Registrasi mitra baru dengan data valid | Positif | Isi nama, email unik, No. WhatsApp, kota, level mitra (`Reseller`/`Agen`/`Sub DB`/`DB All`), password ≥ 6 karakter & konfirmasi cocok | Akun terbuat dengan saldo awal `Rp 0`, langsung login/mendapat token, diarahkan ke aplikasi | |
| [ ] | **BB-AUTH-02** | Registrasi dengan email sudah terdaftar | Negatif | Daftar menggunakan email yang sudah ada di sistem (mis. `dewi.lestari@gmail.com`) | Registrasi ditolak dengan pesan error validasi email sudah terdaftar (`422`) | |
| [ ] | **BB-AUTH-03** | Registrasi dengan password < 6 karakter atau konfirmasi tidak cocok | Boundary / Negatif | Input password `12345` atau konfirmasi berbeda | Muncul pesan validasi minimal 6 karakter / konfirmasi password tidak cocok | |
| [ ] | **BB-AUTH-04** | Login mitra dengan email atau nomor HP yang valid | Positif | Login melalui halaman Login Mitra menggunakan email atau nomor HP dan password benar | Login berhasil, token tersimpan, user masuk sesuai peran Mitra | |
| [ ] | **BB-AUTH-05** | Login dengan password salah atau akun tidak terdaftar | Negatif | Input email valid + password salah, atau email acak | Login ditolak (`401`), tampil pesan "Email/No. HP atau password salah." | |
| [ ] | **BB-AUTH-06** | Login menggunakan akun berstatus nonaktif | Negatif | Login dengan akun nonaktif (`ayu.puspita@gmail.com`) | Login ditolak (`403`), tampil pesan akun belum aktif / dinonaktifkan | |
| [ ] | **BB-AUTH-07** | Login panel Admin sesuai role | Positif | Login lewat tab/panel Admin dengan akun `Marketing`, `Finance`, atau `Owner` yang sesuai | Berhasil masuk ke Dashboard Purchasing / Finance / Owner masing-masing | |
| [ ] | **BB-AUTH-08** | Login panel Admin dengan role tab tidak cocok | Negatif | Pilih tab/role `Owner`, tetapi login menggunakan akun `Finance` atau `Mitra` | Akses ditolak (`403`) dengan pesan ketidaksesuaian level/role | |
| [ ] | **BB-AUTH-09** | Lupa password & Reset password | Positif | Klik Lupa Password → masukkan email/HP terdaftar → masukkan token verifikasi & password baru ≥ 6 karakter | Kode/token reset diproses, password berhasil diperbarui dan bisa dipakai login | |
| [ ] | **BB-AUTH-10** | Logout & proteksi sesi berakhir | Positif | Klik tombol Keluar (Logout), lalu coba akses halaman dashboard atau API terproteksi | Sesi terhapus, diarahkan ke halaman Logout/Login; akses terproteksi mengembalikan `401` | |

---

## 3. Modul 2 — Etalase Toko, Katalog Produk & Wishlist

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-CAT-01** | Tampilan etalase untuk Guest (belum login) | Positif | Buka beranda & katalog tanpa login | Produk aktif, kategori, brand, banner PO, dan section Sale tampil dengan harga publik | |
| [ ] | **BB-CAT-02** | Harga otomatis menyesuaikan level mitra | Positif | Login sebagai `DB All` vs `Reseller`, lalu buka halaman katalog & detail produk | Diskon/harga mitra tampil otomatis sesuai level masing-masing | |
| [ ] | **BB-CAT-03** | Filter katalog berdasarkan Brand, Kategori, Status PO, dan Pencarian | Positif | Pilih kombinasi filter brand, kategori, status (`Open`/`Sale`), dan ketik kata kunci nama/SKU | Daftar produk tersaring akurat sesuai seluruh kriteria yang dipilih | |
| [ ] | **BB-CAT-04** | Pencarian dengan kata kunci tidak ditemukan | Boundary | Ketik kata kunci acak yang tidak ada di produk | Tampil state kosong (empty state) yang rapi tanpa error/crash | |
| [ ] | **BB-CAT-05** | Detail produk & pemilihan varian (Model, Ukuran, Warna) | Positif | Buka satu produk, pilih kombinasi model, size, color, dan cek info estimasi DP/termin | Harga varian/addon, stok/kuota, dan simulasi termin DP tampil sesuai pilihan | |
| [ ] | **BB-CAT-06** | Guest menekan Tambah ke Keranjang / Wishlist | Negatif | Tanpa login, klik tombol Tambah ke Keranjang atau Wishlist | Muncul modal/ajakan Login (`LoginPromptModal`) dan aksi tidak dieksekusi | |
| [ ] | **BB-CAT-07** | Toggle Wishlist oleh Mitra | Positif | Login sebagai Mitra, klik ikon Wishlist pada produk untuk menambah lalu menghapusnya | Produk tersimpan di daftar Wishlist dan terhapus kembali saat di-toggle ulang | |

---

## 4. Modul 3 — Keranjang Belanja & Checkout Pre-Order

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-CHK-01** | Tambah produk ke keranjang & ubah jumlah (qty) | Positif | Dari Detail Produk, pilih varian dan qty > 1, klik Tambah ke Keranjang, lalu ubah qty di halaman Keranjang | Item masuk ke keranjang (modal sukses tampil), subtotal & jumlah badge keranjang terhitung ulang | |
| [ ] | **BB-CHK-02** | Hapus item atau kosongkan keranjang | Positif | Klik hapus pada 1 item atau bersihkan keranjang | Item terhapus dari keranjang dan tersinkron ke server setelah refresh halaman | |
| [ ] | **BB-CHK-03** | Checkout dengan alamat tunggal & pilih ekspedisi | Positif | Buka Checkout, pilih 1 alamat pengiriman, pilih kurir, isi catatan opsional, lalu buat pesanan | Pesanan PO terbentuk (`INV-...`/`PO-...`), jadwal termin DP/Cicilan/Pelunasan terbuat otomatis | |
| [ ] | **BB-CHK-04** | Checkout dengan Split Address (pecah alamat kirim) | Positif | Aktifkan fitur Split Address pada item pesanan untuk membagi pengiriman ke ≥ 2 alamat | Pesanan tersimpan dengan rincian distribusi alamat per item (`splits_data`) secara akurat | |
| [ ] | **BB-CHK-05** | Checkout produk yang PO-nya sudah ditutup (`Closed PO`) | Negatif | Coba checkout produk yang tanggal tutup PO sudah lewat atau berstatus `closed` | Sistem menolak checkout (`422`) dengan pesan bahwa PO produk sudah ditutup | |
| [ ] | **BB-CHK-06** | Checkout oleh akun Admin internal (`Marketing`/`Finance`/`Owner`) | Negatif | Login sebagai admin, coba melakukan checkout dari etalase toko | Sistem menolak (`403`) dan mengarahkan admin memakai menu Input Pesanan Manual Purchasing | |
| [ ] | **BB-CHK-07** | Validasi Checkout tanpa item atau nominal tidak valid | Boundary | Coba submit checkout saat keranjang kosong atau total < Rp 1.000 | Tombol nonaktif / API menolak dengan pesan validasi (`422`) | |

---

## 5. Modul 4 — Dashboard Mitra

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-MTR-01** | Ringkasan Dashboard Mitra | Positif | Buka tab **Dashboard** pada Dashboard Mitra | Menampilkan saldo deposit, total tagihan, ringkasan pesanan aktif, dan navigasi cepat | |
| [ ] | **BB-MTR-02** | Pembaruan Profil & Foto Avatar Mitra | Positif | Buka tab **Profil**, ubah nama/No. HP/kota dan unggah foto avatar (JPG/PNG ≤ 5 MB) | Profil berhasil disimpan dan tetap tampil setelah reload halaman | |
| [ ] | **BB-MTR-03** | Manajemen Buku Alamat (Tambah, Ubah, Hapus, Alamat Utama) | Positif | Buka tab **Alamat**, tambah alamat baru dengan wilayah Indonesia, edit, jadikan utama, dan hapus | Data alamat tersimpan di server dan muncul di pilihan Checkout | |
| [ ] | **BB-MTR-04** | Unggah bukti pembayaran tagihan (DP / Cicilan / Pelunasan / Ongkir) | Positif | Buka tab **Tagihan**, pilih pesanan yang ACC Marketing, pilih rekening tujuan, isi nominal & unggah bukti transfer (JPG/PNG/WEBP ≤ 5 MB) | Bukti terkirim, status pembayaran menjadi `Menunggu Verifikasi` Finance | |
| [ ] | **BB-MTR-05** | Pembayaran tagihan menggunakan Saldo Deposit (saldo cukup) | Positif | Pada tab **Tagihan**, pilih bayar dengan Saldo Deposit untuk nominal ≤ saldo deposit aktif | Pembayaran langsung berstatus `Disetujui`, saldo deposit berkurang, histori deposit & status termin terbarui | |
| [ ] | **BB-MTR-06** | Pembayaran menggunakan Saldo Deposit melebihi saldo | Negatif / Boundary | Coba bayar tagihan memakai Saldo Deposit dengan nominal > sisa saldo | Sistem menolak (`422`) dengan pesan saldo deposit tidak mencukupi | |
| [ ] | **BB-MTR-07** | Pengajuan Top-Up Saldo Deposit | Positif | Buka tab **Deposit**, masukkan nominal top-up, pilih rekening, unggah bukti transfer | Pengajuan top-up tercatat dengan status `Menunggu Verifikasi` dan saldo belum bertambah sebelum ACC Finance | |
| [ ] | **BB-MTR-08** | Riwayat Tagihan, Riwayat Pembayaran & Cetak Invoice | Positif | Buka tab **Riwayat Tagihan** & **Riwayat Pembayaran**, lalu klik lihat/cetak Invoice | Daftar invoice, rincian termin, status verifikasi, dan tab cetak invoice (`printInvoice`) tampil sesuai data | |
| [ ] | **BB-MTR-09** | Ubah Password Mitra (valid & password lama salah) | Positif & Negatif | Tab **Ubah Password**: uji dengan password lama salah (harus gagal), lalu password lama benar + password baru ≥ 6 karakter + konfirmasi cocok | Gagal saat password lama salah (`422`), berhasil saat valid dan bisa login dengan password baru | |
| [ ] | **BB-MTR-10** | Detail Pesanan Saya, Ubah Alamat & Pembatalan Mandiri | Positif | Tab **Pesanan Saya**: lihat detail, ubah alamat pada pesanan belum dikirim, dan batalkan pesanan yang masih berstatus `Menunggu ACC Marketing` / `Menunggu DP` (belum ada bayar ACC) | Alamat terbarui; pesanan yang memenuhi syarat berubah menjadi `Dibatalkan` | |
| [ ] | **BB-MTR-11** | Pembatalan mandiri pesanan yang sudah memiliki pembayaran disetujui | Negatif | Coba batalkan pesanan yang DP/pembayarannya sudah di-ACC Finance | Sistem menolak pembatalan mandiri (`422`) dan meminta menghubungi admin | |

---

## 6. Modul 5 — Dashboard Admin Purchasing (Marketing)

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-PRC-01** | ACC atau Tolak Pesanan Masuk | Positif | Buka tab **ACC Pesanan Masuk**, pilih pesanan pending → klik ACC (atau Tolak dengan alasan) | Jika ACC: status berubah menjadi `Menunggu DP` & mitra bisa bayar DP. Jika Tolak: status menjadi `Batal` | |
| [ ] | **BB-PRC-02** | List Pesanan PO & pembaruan status produksi | Positif | Buka tab **List Pesanan PO**, filter pesanan, ubah status produksi (mis. Proses Produksi / Barang Datang) | Perubahan status produksi tersimpan ke database dan terlihat di dashboard lain | |
| [ ] | **BB-PRC-03** | Input Pesanan Manual oleh Purchasing | Positif | Buka tab **Input Pesanan**, pilih mitra, produk, varian, qty, kurir, lalu simpan | Pesanan baru masuk atas nama mitra tersebut lengkap dengan invoice & terminnya | |
| [ ] | **BB-PRC-04** | Rekap Checkout per Produk | Positif | Buka tab **Rekap Checkout** | Rekap jumlah item terjual/kuota terpakai per produk dan varian tampil akurat | |
| [ ] | **BB-PRC-05** | CRUD Katalog Produk PO & Validasi Skema Termin (100%) | Positif & Boundary | Tab **Katalog Produk PO**: tambah/edit produk, varian (model/size/color/stok/harga/HPP), gambar/video (≤ 20 MB), serta atur tahap termin (2 atau 3 tahap) | Produk tersimpan jika total persentase termin = 100%; jika total termin ≠ 100% atau data wajib kosong, form memberi peringatan/menolak | |
| [ ] | **BB-PRC-06** | Manajemen Batch PO, Kategori, Brand Vendor & Supplier | Positif | Tambah dan ubah data pada tab **Batch PO**, **Kategori Produk**, **Brand Vendor** (beserta persentase diskon per level mitra), dan **Supplier Pabrik** | Data master tersimpan, muncul di dropdown katalog, dan diskon brand memengaruhi harga mitra | |
| [ ] | **BB-PRC-07** | Pengelolaan Data Mitra, Input Bukti TF Manual & Review Pengajuan | Positif | Cek tab **Mitra & User**, buat/pantau **Input Bukti TF**, dan **Review Pengajuan** pembayaran ke vendor/owner | Data mitra tampil (Purchasing tidak bisa membuat/menghapus akun secara langsung jika dibatasi ke Owner), pengajuan & bukti TF tercatat | |
| [ ] | **BB-PRC-08** | Soft-Delete (Trash) & Restore Pesanan | Positif | Hapus sementara (trash) satu pesanan dari list, buka tab **Penjualan Terhapus**, lalu lakukan **Restore** | Pesanan berpindah ke Penjualan Terhapus saat di-trash dan kembali aktif setelah di-restore | |
| [ ] | **BB-PRC-09** | Master Ekspedisi & Rekening Bank (Publikasi) | Positif | Buka tab **Ekspedisi** untuk tambah/edit/nonaktifkan kurir; cek tampilan **Rekening Bank** | Data kurir terbarui di form checkout; akses ubah rekening bank keuangan tetap dibatasi pada Finance/Owner | |

---

## 7. Modul 6 — Dashboard Admin Finance

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-FIN-01** | Verifikasi Pembayaran DP, Pelunasan & Ongkir (ACC / Tolak) | Positif | Buka tab **Verifikasi DP** / **Verifikasi Pelunasan** / **Verifikasi Ongkir**, buka foto bukti transfer → klik ACC atau Tolak dengan alasan | Jika ACC: termin berstatus `Lunas`, total terbayar invoice bertambah, progres order maju. Jika Tolak: status `Ditolak` beserta alasan | |
| [ ] | **BB-FIN-02** | Verifikasi Deposit Mitra (ACC / Tolak) | Positif | Buka tab **Verifikasi Deposit**, cek bukti transfer top-up → ACC atau Tolak | Jika ACC: `deposit_balance` mitra bertambah sebesar nominal deposit. Jika Tolak: saldo mitra tidak berubah | |
| [ ] | **BB-FIN-03** | Proteksi verifikasi ulang transaksi yang sudah diproses | Negatif | Coba verifikasi ulang data pembayaran atau deposit yang statusnya sudah `Disetujui` / `Ditolak` | API menolak (`422`) dengan pesan tidak dapat diverifikasi ulang | |
| [ ] | **BB-FIN-04** | Input Ongkir & Ekspedisi | Positif | Buka tab **Input Ongkir**, pilih pesanan yang siap dihitung ongkirnya, pilih ekspedisi & input nominal ongkir | Tagihan ongkir ditambahkan ke invoice pesanan dan muncul di tagihan mitra | |
| [ ] | **BB-FIN-05** | Pengiriman, Input Nomor Resi & Cetak Label Pengiriman | Positif | Buka tab **Pengiriman & Resi** (`Siap Kirim` → `Dikirim` → `Selesai`), input nomor resi dan cetak label | Nomor resi tersimpan, status berpindah ke `Dikirim` / `Selesai`, label pengiriman (`printShippingLabel`) tercetak rapi | |
| [ ] | **BB-FIN-06** | Input Bukti TF Manual & Pengajuan Dana ke Owner | Positif | Tab **Input Bukti TF** & **Pengajuan ke Owner**: catat pembayaran manual atau buat/edit/hapus pengajuan pembayaran vendor ke Owner | Pengajuan muncul di antrean approval **Owner Dashboard** | |
| [ ] | **BB-FIN-07** | Buku Kas Masuk/Keluar & Tagihan/Reminder WA | Positif | Buka tab **Buku Kas** & **Tagihan & Reminder**, cek mutasi masuk/keluar dan klik tombol Reminder WhatsApp | Saldo buku kas akurat; klik Reminder WA membuka tautan `wa.me` berisi template tagihan mitra | |
| [ ] | **BB-FIN-08** | CRUD Master Rekening Bank & Pengaturan Bisnis | Positif | Buka tab **Rekening Bank**, tambah/edit/nonaktifkan/hapus rekening tujuan transfer | Rekening aktif muncul di halaman Tagihan & Deposit Mitra | |
| [ ] | **BB-FIN-09** | Rekap PO, Rekap Fee & Ekspor Laporan Excel/CSV | Positif | Buka tab **Rekap PO**, **Rekap Fee**, dan **Ekspor Laporan**, lalu unduh laporan | File Excel/CSV terunduh tanpa error dan datanya sesuai ringkasan transaksi | |

---

## 8. Modul 7 — Dashboard Owner / Direksi

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-OWN-01** | Ringkasan Eksekutif Owner | Positif | Buka tab **Dashboard** pada Owner Dashboard | KPI omzet, piutang, pengajuan menunggu approval, dan performa brand tampil akurat | |
| [ ] | **BB-OWN-02** | Approval Pengajuan Dana & Tandai Transfer | Positif | Tab **Approval Pengajuan**: setujui/tolak pengajuan dari Finance/Purchasing. Lalu di tab **Tandai Transfer**, tandai pengajuan yang disetujui sebagai sudah ditransfer | Status pengajuan berubah sesuai keputusan, tercatat di **Riwayat Pengajuan** dan **Buku Kas** | |
| [ ] | **BB-OWN-03** | Monitoring Pesanan, Piutang Mitra, Rekap Omzet & Rekap Fee | Positif | Periksa tab **Pesanan PO**, **Piutang Mitra**, **Rekap Omzet**, dan **Rekap Fee** | Seluruh data lintas brand/mitra sinkron dan filter bekerja dengan benar | |
| [ ] | **BB-OWN-04** | Manajemen Tim & Hak Akses (CRUD User oleh Owner) | Positif | Buka tab **Tim & Akses**, tambah user baru (Mitra / Marketing / Finance / Owner), edit level/status aktif, atau hapus user | Akun tersimpan ke database, password sementara tampil (jika ada), user bisa login sesuai role barunya | |
| [ ] | **BB-OWN-05** | Kinerja Tim Admin & Buku Kas Perusahaan | Positif | Buka tab **Kinerja Tim** dan **Buku Kas** | Statistik aktivitas tim admin & arus kas perusahaan tampil sesuai data transaksi | |
| [ ] | **BB-OWN-06** | Audit Trail (Jejak Aktivitas) | Positif | Lakukan aksi (login/ACC/ubah data), lalu buka tab **Audit Trail**; uji juga hapus log tertentu | Setiap aktivitas penting tercatat lengkap (aktor, modul, deskripsi, IP/waktu) | |
| [ ] | **BB-OWN-07** | Hapus Permanen Data Kritis (hanya Owner) | Positif | Uji hapus permanen data master/pesanan yang sudah di-trash oleh akun Owner | Data terhapus permanen dari database tanpa merusak integritas sistem | |

---

## 9. Modul 8 — Keamanan, Otorisasi (RBAC), Validasi Upload & Non-Fungsional

| Status | ID | Skenario Uji | Tipe | Data Uji / Langkah Pengujian | Hasil yang Diharapkan | Catatan / Hasil Aktual |
| :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| [ ] | **BB-SEC-01** | Pembatasan akses endpoint Management oleh Mitra | Negatif | Menggunakan token Mitra, coba akses halaman/API `/api/management/*` | Ditolak dengan status `403 Forbidden` | |
| [ ] | **BB-SEC-02** | Pembatasan fitur khusus Owner oleh Marketing/Finance | Negatif | Menggunakan token Marketing/Finance, coba tambah/edit/hapus user, akses `activity-logs`, atau hapus permanen order/produk | Ditolak dengan status `403 Forbidden` | |
| [ ] | **BB-SEC-03** | Pembatasan fitur keuangan oleh Marketing (Purchasing) | Negatif | Menggunakan token Marketing, coba akses verifikasi DP/Deposit atau CRUD rekening bank (`/api/management/payments/*/verify`, `/bank-accounts`) | Ditolak dengan status `403 Forbidden` | |
| [ ] | **BB-SEC-04** | Isolasi data antar Mitra (IDOR Check) | Negatif | Login sebagai Mitra A, coba lihat detail order, invoice, ubah alamat, atau batalkan order milik Mitra B | Akses ditolak (`404` / `403`) dan data Mitra B tidak bocor | |
| [ ] | **BB-SEC-05** | Validasi tipe & ukuran berkas unggahan (Mitra vs Admin) | Boundary / Negatif | 1) Mitra unggah `.pdf`/`.exe` atau gambar > 5 MB.<br>2) Admin unggah berkas > 20 MB atau format terlarang | Sistem menolak unggahan (`422`) dengan pesan format/batas ukuran yang sesuai (Mitra maks 5 MB gambar; Admin maks 20 MB gambar/video) | |
| [ ] | **BB-SEC-06** | Rate Limiting / Throttle pada Login & Aksi Sensitif | Boundary | Lakukan percobaan login Admin gagal > 5 kali dalam 1 menit (atau login Mitra > 20 kali/menit) | Sistem memblokir sementara dengan respon `429 Too Many Requests` | |
| [ ] | **BB-SEC-07** | Responsivitas Tampilan (Desktop & Mobile) | Non-Fungsional | Buka etalase toko dan keempat dashboard pada layar Desktop (1366×768+) dan Mobile (375×812) | Layout, sidebar/drawer, tabel, dan modal tetap terbaca rapi tanpa overflow yang merusak fungsi | |

---

## 10. Rekapitulasi Hasil Pengujian

| Modul | Total Kasus Uji | Pass | Fail | Belum Diuji | Persentase Keberhasilan |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 1. Autentikasi & Sesi | 10 | | | | |
| 2. Etalase, Katalog & Wishlist | 7 | | | | |
| 3. Keranjang & Checkout | 7 | | | | |
| 4. Dashboard Mitra | 11 | | | | |
| 5. Dashboard Admin Purchasing | 9 | | | | |
| 6. Dashboard Admin Finance | 9 | | | | |
| 7. Dashboard Owner | 7 | | | | |
| 8. Keamanan, RBAC & Non-Fungsional | 7 | | | | |
| **TOTAL** | **67** | | | | |

### Daftar Temuan Bug / Catatan Perbaikan
| No | ID Skenario | Tingkat Keparahan (Critical / High / Medium / Low) | Deskripsi Temuan | Status Perbaikan |
| :---: | :--- | :--- | :--- | :--- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
