/* =========================================================
 * Aplikasi Manajemen Bisnis
 * Pengelolaan barang, stok, penjualan, pembelian & keuangan.
 * Data disimpan di localStorage browser.
 * ========================================================= */
(function () {
  'use strict';

  const STORAGE_KEY = 'manajemen-bisnis-v1';
  const CAT_PURCHASE = 'Pembelian Barang';
  const CAT_SALE = 'Penjualan';
  const CAT_SALE_RET = 'Retur Penjualan'; // uang dikembalikan ke pelanggan
  const CAT_PURCH_RET = 'Retur Pembelian'; // uang dikembalikan pemasok
  // Kategori sistem untuk piutang/utang di luar faktur (tidak masuk laba rugi)
  const DEBT_CAT = {
    receivable: { open: 'Pinjaman Diberikan', pay: 'Penerimaan Piutang' },
    payable: { open: 'Pinjaman Diterima', pay: 'Pembayaran Utang' },
  };
  const NON_PL = new Set([CAT_SALE, CAT_PURCHASE, CAT_SALE_RET, CAT_PURCH_RET, 'Modal Masuk', 'Prive / Tarik Modal',
    DEBT_CAT.receivable.open, DEBT_CAT.receivable.pay, DEBT_CAT.payable.open, DEBT_CAT.payable.pay]);

  const DEFAULT_WA_TEMPLATE = [
    'Halo {nama},',
    '',
    'Kami dari *{bisnis}* ingin mengingatkan tagihan berikut:',
    '{rincian}',
    '',
    'Total yang perlu dibayar: *{total_sisa}*',
    '{info_bayar}',
    '',
    'Mohon dapat diselesaikan. Abaikan pesan ini jika sudah membayar. Terima kasih 🙏',
  ].join('\n');

  const DEFAULT_STATE = {
    settings: {
      name: 'Bisnis Saya',
      address: '',
      phone: '',
      ownerWa: '',
      defaultCreditLimit: 0, // 0 = tanpa batas
      creditMode: 'block', // 'block' = tolak, 'warn' = peringatan + konfirmasi
      blockOverdue: false, // tolak tempo baru jika pelanggan punya tagihan terlambat
      city: '',
      signName: '',
      signTitle: 'Pemilik',
      letterDays: 7, // batas waktu pembayaran di surat tagihan (hari)
      logo: '', // gambar (data URL) untuk kop faktur, surat & sidebar
      signImage: '', // gambar tanda tangan / cap untuk surat tagihan
      receiptWidth: 58, // lebar kertas struk thermal (mm): 58 atau 80
      planDays: 30, // acuan rata-rata penjualan untuk rencana belanja (hari)
      planCover: 14, // stok diharapkan cukup untuk N hari
      expWarnDays: 30, // peringatan kedaluwarsa (hari sebelum ED)
      slowDays: 90, // barang 'lambat' bila stok cukup lebih dari N hari
      receiptFooter: 'Terima kasih atas kunjungan Anda\nBarang yang sudah dibeli tidak dapat ditukar',
      receiptLogo: true,
      autoPrintReceipt: false,
      points: { on: true, per: 10000, value: 100, minRedeem: 10, maxPct: 50 }, // program poin member
      autoLockMin: 0, // kunci otomatis setelah tidak aktif (menit), 0 = mati
      posWarehouse: '', // gudang/lokasi yang dipakai kasir (kosong = gudang default)
      payInfo: '',
      waTemplate: DEFAULT_WA_TEMPLATE,
      incomeCategories: [CAT_SALE, 'Pendapatan Lain', 'Modal Masuk'],
      expenseCategories: [CAT_PURCHASE, 'Gaji Karyawan', 'Sewa', 'Listrik & Air', 'Transportasi', 'Pemasaran', 'Operasional Lain', 'Prive / Tarik Modal'],
    },
    warehouses: [{ id: 'main', name: 'Gudang Utama', code: 'UTM', address: '', isDefault: true }],
    transfers: [],
    opnames: [], // sesi stok opname per gudang
    returns: [], // retur penjualan & pembelian
    products: [],
    movements: [],
    sales: [],
    purchases: [],
    transactions: [],
    debts: [],
    contacts: {},
    letters: [], // riwayat surat tagihan yang dicetak
    users: [], // pengguna & PIN (kosong = tanpa login)
    logs: [], // log aktivitas
    promos: [], // promo otomatis kasir
    shifts: [], // shift kasir & hitung laci
    members: [], // member pelanggan
    pointLog: [], // mutasi poin member
    batches: [], // batch tanggal kedaluwarsa (ED)
    orders: [], // pesanan pembelian ke pemasok
    recovery: '', // hash kode pemulihan PIN pemilik
    counters: { sale: 0, purchase: 0, receivable: 0, payable: 0 },
  };

  // ---------- State ----------
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return migrate(JSON.parse(raw));
    } catch (e) { console.error('Gagal memuat data', e); }
    return structuredClone(DEFAULT_STATE);
  }
  /** Melengkapi data versi lama: faktur tanpa riwayat pembayaran dianggap lunas. */
  function migrate(data) {
    const s = Object.assign(structuredClone(DEFAULT_STATE), data);
    s.counters = Object.assign({}, DEFAULT_STATE.counters, s.counters);
    s.debts = s.debts || [];
    s.contacts = s.contacts || {};
    s.letters = s.letters || [];
    // Multi-gudang: data lama dipindahkan ke "Gudang Utama"
    if (!Array.isArray(s.warehouses) || !s.warehouses.length) s.warehouses = structuredClone(DEFAULT_STATE.warehouses);
    s.transfers = s.transfers || [];
    s.returns = s.returns || [];
    s.opnames = s.opnames || [];
    s.users = s.users || [];
    s.logs = s.logs || [];
    s.promos = s.promos || [];
    s.shifts = s.shifts || [];
    s.members = s.members || [];
    s.pointLog = s.pointLog || [];
    s.batches = s.batches || [];
    s.orders = s.orders || [];
    const defWh = (s.warehouses.find((w) => w.isDefault && !w.deleted) || s.warehouses[0]).id;
    s.products.forEach((p) => {
      if (!p.stocks) p.stocks = { [defWh]: p.stock || 0 };
      p.stock = Object.values(p.stocks).reduce((a, b) => a + b, 0);
    });
    s.movements.forEach((m) => { if (!m.warehouseId) m.warehouseId = defWh; });
    s.sales.concat(s.purchases).forEach((x) => { if (!x.warehouseId) x.warehouseId = defWh; });
    s.settings = Object.assign(structuredClone(DEFAULT_STATE.settings), s.settings);
    ['sales', 'purchases'].forEach((k) => s[k].forEach((inv) => {
      if (Array.isArray(inv.payments)) return;
      const tx = s.transactions.find((t) => t.ref === inv.id);
      inv.payments = [{ id: uid(), date: inv.date, amount: inv.total, method: inv.method, note: '', txId: tx ? tx.id : '' }];
    }));
    return s;
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.error(e);
      toast('Penyimpanan browser penuh. Hapus gambar yang besar atau lakukan backup lalu bersihkan data lama.', 'error');
      return false;
    }
  }

  // ---------- Utils ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const monthKey = (d) => d.slice(0, 7);
  const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; };
  const rupiah = (n) => { const v = Math.round(n || 0); return (v < 0 ? '− Rp ' : 'Rp ') + Math.abs(v).toLocaleString('id-ID'); };
  const fmtNum = (n) => (n || 0).toLocaleString('id-ID');
  const fmtDate = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
  const monthName = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const METHOD_OPTIONS = '<option>Tunai</option><option>Transfer</option><option>QRIS</option><option>Kartu</option>';
  const product = (id) => state.products.find((p) => p.id === id);
  const pad = (n, l = 4) => String(n).padStart(l, '0');
  const round2 = (n) => Math.round(n * 100) / 100;
  const isoDate = (x) => x.getFullYear() + '-' + pad(x.getMonth() + 1, 2) + '-' + pad(x.getDate(), 2);
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return isoDate(x); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);

  let state = load();

  function toast(msg, type) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (type === 'error' ? ' error' : '');
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), 2600);
  }

  function openModal(title, html, onMount, wide) {
    $('#modal .modal').style.maxWidth = wide ? '980px' : '';
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').hidden = false;
    if (onMount) onMount($('#modalBody'));
    const first = $('#modalBody input, #modalBody select');
    if (first) first.focus();
  }
  function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }

  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  /** Cetak potongan HTML saja (di luar jendela modal), mendukung banyak halaman. */
  function printHTML(html, pageCss) {
    const root = $('#printRoot');
    root.innerHTML = html;
    let style = null;
    if (pageCss) {
      style = document.createElement('style');
      style.textContent = pageCss;
      document.head.appendChild(style);
    }
    const done = () => { root.innerHTML = ''; if (style) style.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  /**
   * Baca file gambar, perkecil agar hemat penyimpanan, kembalikan data URL PNG.
   * removeWhite: jadikan latar terang transparan (untuk foto tanda tangan di kertas).
   */
  function loadImage(file, maxW, maxH, removeWhite) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('Pilih file gambar (PNG/JPG).'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File gambar tidak dapat dibuka.'));
        img.onload = () => {
          const scale = Math.min(1, maxW / img.width, maxH / img.height);
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          if (removeWhite) {
            const data = ctx.getImageData(0, 0, c.width, c.height);
            const px = data.data;
            for (let i = 0; i < px.length; i += 4) {
              const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
              if (lum > 175) px[i + 3] = 0;
              else if (lum > 120) px[i + 3] = Math.round(px[i + 3] * (175 - lum) / 55); // tepi halus
            }
            ctx.putImageData(data, 0, 0);
          }
          resolve(c.toDataURL('image/png'));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  const initials = (name) => esc((name || 'B').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase());

  function toCSV(rows) {
    return rows.map((r) => r.map((c) => {
      const s = String(c ?? '');
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\n');
  }

  // ---------- Domain logic ----------
  function addMovement(productId, type, qty, date, ref, note, warehouseId, extra) {
    state.movements.push(Object.assign({ id: uid(), date, productId, type, qty, ref: ref || '', note: note || '', warehouseId: warehouseId || defaultWh() }, extra || {}));
  }

  // ---------- Gudang ----------
  // p.stocks = { [idGudang]: jumlah }, p.stock = total semua gudang (selalu disinkronkan oleh changeStock).
  const warehouses = () => state.warehouses.filter((w) => !w.deleted);
  const warehouse = (id) => state.warehouses.find((w) => w.id === id);
  const defaultWh = () => (warehouses().find((w) => w.isDefault) || warehouses()[0] || { id: 'main' }).id;
  const whName = (id) => { const w = warehouse(id); return w ? w.name + (w.deleted ? ' (dihapus)' : '') : '-'; };
  const multiWh = () => warehouses().length > 1;
  const stockAt = (p, wh) => (wh ? round2((p.stocks || {})[wh] || 0) : p.stock);
  function changeStock(p, wh, delta) {
    p.stocks = p.stocks || {};
    p.stocks[wh] = round2((p.stocks[wh] || 0) + delta);
    if (p.stocks[wh] === 0 && wh !== defaultWh()) delete p.stocks[wh];
    p.stock = round2(Object.values(p.stocks).reduce((a, b) => a + b, 0));
  }
  const posWh = () => (warehouse(state.settings.posWarehouse) && !warehouse(state.settings.posWarehouse).deleted ? state.settings.posWarehouse : defaultWh());
  /** <select> gudang; kosong jika hanya ada satu gudang (UI tetap sederhana). */
  function whSelect(name, selected, label, attrs = '') {
    if (!multiWh()) return '';
    return `<div><label>${label || 'Gudang'}</label><select name="${name}" ${attrs}>${warehouses().map((w) => `<option value="${w.id}" ${w.id === selected ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>`;
  }
  /** Ringkasan stok per gudang, mis. "UTM 10 · TKO 5". */
  // ---------- Satuan bertingkat ----------
  // p.unit = satuan dasar (stok selalu dalam satuan ini). p.units = [{ name, factor, price, barcode }]
  // mis. { name: 'dus', factor: 40, price: 128000 }. Baris faktur menyimpan unit & factor;
  // jumlah satuan dasar = qty × factor. HPP baris (cost) = harga pokok per satuan yang dijual.
  const unitsOf = (p) => (Array.isArray(p.units) ? p.units : []).filter((u) => u.name && u.factor > 1);
  const fac = (i) => i.factor || 1;
  const bq = (i) => round2(i.qty * fac(i));
  const unitDef = (p, name) => (!name || name === p.unit ? { name: p.unit, factor: 1 } : unitsOf(p).find((u) => u.name === name) || { name: p.unit, factor: 1 });
  /** Harga jual per satuan: satuan dasar mengikuti harga grosir, satuan besar memakai harganya sendiri. */
  const unitPrice = (p, u, qty) => (fac(u) === 1 ? priceFor(p, qty) : u.price || round2(p.sellPrice * u.factor));
  /** Tampilkan jumlah dasar dalam satuan besar, mis. 495 pcs → "12 dus 15 pcs". */
  function fmtUnits(p, qty) {
    const us = unitsOf(p).slice().sort((a, b) => b.factor - a.factor);
    if (!us.length || qty <= 0) return '';
    let rest = qty;
    const parts = [];
    us.forEach((u) => { const n = Math.floor(rest / u.factor + 1e-9); if (n) { parts.push(fmtNum(n) + ' ' + u.name); rest = round2(rest - n * u.factor); } });
    if (!parts.length) return '';
    if (rest) parts.push(fmtNum(rest) + ' ' + p.unit);
    return parts.join(' ');
  }
  const unitOptions = (p, sel) => [{ name: p.unit, factor: 1 }, ...unitsOf(p)].map((u) => `<option value="${esc(u.name)}" ${u.name === sel ? 'selected' : ''}>${esc(u.name)}${u.factor > 1 ? ' (' + fmtNum(u.factor) + ' ' + esc(p.unit) + ')' : ''}</option>`).join('');

  // ---------- Harga grosir ----------
  // p.tiers = [{ min, price }] urut naik; harga berlaku untuk seluruh jumlah di baris jika qty >= min.
  const tiersOf = (p) => (Array.isArray(p.tiers) ? p.tiers : []).filter((t) => t.min > 1 && t.price > 0).sort((a, b) => a.min - b.min);
  function priceFor(p, qty) {
    let price = p.sellPrice;
    tiersOf(p).forEach((t) => { if (qty >= t.min) price = t.price; });
    return price;
  }
  /** Tingkat grosir berikutnya yang belum tercapai, untuk saran "tambah X lagi". */
  const nextTier = (p, qty) => tiersOf(p).find((t) => qty < t.min && t.price < priceFor(p, qty));
  function tierProblem(tiers, sell) {
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      if (!(t.min >= 2)) return 'Jumlah minimum harga grosir harus 2 atau lebih.';
      if (!(t.price > 0)) return 'Isi harga untuk setiap tingkat grosir.';
      if (sell && t.price >= sell) return `Harga grosir ${rupiah(t.price)} harus lebih murah dari harga eceran ${rupiah(sell)}.`;
      if (i && t.min === tiers[i - 1].min) return 'Ada dua tingkat grosir dengan jumlah minimum yang sama.';
      if (i && t.price >= tiers[i - 1].price) return `Tingkat ≥${fmtNum(t.min)} harus lebih murah dari tingkat ≥${fmtNum(tiers[i - 1].min)}.`;
    }
    return '';
  }
  const tierText = (p) => tiersOf(p).map((t) => `≥${fmtNum(t.min)}: ${rupiah(t.price)}`).join(' · ');
  const stockBreakdown = (p) => warehouses().filter((w) => stockAt(p, w.id)).map((w) => `${esc(w.code || w.name)} ${fmtNum(stockAt(p, w.id))}`).join(' · ');

  function addTransaction(t) {
    const tx = Object.assign({ id: uid(), date: today(), note: '', ref: '', by: who() }, t);
    // transaksi kas hari ini selama shift kasir terbuka ikut dihitung di laci shift tersebut
    const sh = tx.date === today() && state.shifts && state.shifts.find((x) => !x.closeAt && x.by === who());
    if (sh) tx.shiftId = sh.id;
    state.transactions.push(tx);
    return tx;
  }

  function balance() {
    return state.transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
  }

  function inventoryValue(wh) {
    return state.products.reduce((s, p) => s + stockAt(p, wh) * p.buyPrice, 0);
  }

  function lowStock() {
    return state.products.filter((p) => p.stock <= p.minStock);
  }

  // ---------- Piutang & utang ----------
  // Dokumen = faktur penjualan (piutang), faktur pembelian (utang), atau catatan manual (state.debts).
  // src: 'sale' | 'purchase' | 'debt'
  const paidOf = (d) => round2((d.payments || []).reduce((a, p) => a + p.amount, 0));
  // d.returned = nilai retur yang memotong faktur (lihat bagian RETUR)
  const remainingOf = (d) => Math.max(0, round2(d.total - (d.returned || 0) - paidOf(d)));
  const kindOfSrc = (src, d) => (src === 'sale' ? 'receivable' : src === 'purchase' ? 'payable' : d.kind);

  function statusOf(d) {
    if (remainingOf(d) <= 0) return ['Lunas', 'badge-green'];
    if (d.dueDate && d.dueDate < today()) return ['Jatuh Tempo', 'badge-red'];
    if (paidOf(d) > 0) return ['Sebagian', 'badge-yellow'];
    return ['Belum Bayar', 'badge-blue'];
  }

  function docsOf(kind) {
    const inv = (kind === 'receivable' ? state.sales : state.purchases).map((d) => ({ src: kind === 'receivable' ? 'sale' : 'purchase', d }));
    const man = state.debts.filter((x) => x.kind === kind).map((d) => ({ src: 'debt', d }));
    return inv.concat(man);
  }
  const openDocs = (kind) => docsOf(kind).filter((x) => remainingOf(x.d) > 0);
  const outstanding = (kind) => round2(openDocs(kind).reduce((a, x) => a + remainingOf(x.d), 0));

  /** Mencatat pembayaran atas dokumen + transaksi kas terkait. */
  function recordPayment(src, d, { date, amount, method, note }) {
    const kind = kindOfSrc(src, d);
    const category = src === 'sale' ? CAT_SALE : src === 'purchase' ? CAT_PURCHASE : DEBT_CAT[kind].pay;
    const text = note || ((kind === 'receivable' ? 'Pembayaran piutang ' : 'Pembayaran utang ') + d.no + (d.party ? ' — ' + d.party : ''));
    const tx = addTransaction({ date, type: kind === 'receivable' ? 'income' : 'expense', category, amount, method, note: text, ref: d.id });
    d.payments = d.payments || [];
    d.payments.push({ id: uid(), date, amount, method: method || '', note: text, txId: tx.id, by: who() });
  }

  function deletePayment(d, payId) {
    const p = d.payments.find((x) => x.id === payId);
    if (!p) return;
    d.payments = d.payments.filter((x) => x.id !== payId);
    state.transactions = state.transactions.filter((t) => t.id !== p.txId);
  }

  // ---------- Kontak & WhatsApp ----------
  // Nomor disimpan per nama pelanggan (tanpa membedakan huruf besar/kecil).
  const contactKey = (name) => (name || '').trim().toLowerCase();
  const phoneOf = (name) => (state.contacts[contactKey(name)] || {}).phone || '';
  function setPhone(name, phone) {
    const k = contactKey(name);
    if (!k) return;
    const p = normPhone(phone);
    if (p) state.contacts[k] = Object.assign(state.contacts[k] || {}, { name: name.trim(), phone: p });
  }

  // ---------- Batas kredit ----------
  // contact.creditLimit: kosong = ikut batas default, 0 = tidak boleh tempo, > 0 = batas dalam Rupiah.
  function customLimitOf(name) {
    const c = state.contacts[contactKey(name)];
    return c && c.creditLimit !== undefined && c.creditLimit !== null && c.creditLimit !== '' ? Number(c.creditLimit) : null;
  }
  function setCreditLimit(name, value) {
    const k = contactKey(name);
    if (!k) return;
    const c = state.contacts[k] || (state.contacts[k] = { name: name.trim(), phone: '' });
    if (value === '' || value === null || value === undefined) delete c.creditLimit;
    else c.creditLimit = Math.max(0, num(value));
    if (!c.phone && c.creditLimit === undefined && !c.address) delete state.contacts[k];
  }
  /** Batas efektif; null berarti tanpa batas. */
  function creditLimitOf(name) {
    const own = customLimitOf(name);
    if (own !== null) return own;
    const def = num(state.settings.defaultCreditLimit);
    return def > 0 ? def : null;
  }
  const partyDocs = (name) => openDocs('receivable').filter((x) => contactKey(x.d.party) === contactKey(name)).map((x) => x.d);
  const creditUsed = (name) => round2(partyDocs(name).reduce((a, d) => a + remainingOf(d), 0));

  /** Cek apakah pelanggan boleh menambah piutang sebesar `add`. */
  function creditCheck(name, add) {
    const limit = creditLimitOf(name);
    const used = creditUsed(name);
    const overdue = partyDocs(name).filter((d) => d.dueDate && d.dueDate < today());
    const problems = [];
    if (add <= 0) return { limit, used, avail: limit === null ? null : Math.max(0, limit - used), overdue, problems };
    if (limit !== null && used + add > limit + 0.001) {
      problems.push(limit === 0 ? `${name} tidak diizinkan membeli secara tempo.`
        : `Melebihi batas kredit ${name}: batas ${rupiah(limit)}, terpakai ${rupiah(used)}, sisa ${rupiah(Math.max(0, limit - used))}, transaksi ini ${rupiah(add)}.`);
    }
    if (state.settings.blockOverdue && overdue.length) {
      problems.push(`${name} masih punya ${overdue.length} tagihan terlambat (${rupiah(overdue.reduce((a, d) => a + remainingOf(d), 0))}).`);
    }
    return { limit, used, avail: limit === null ? null : Math.max(0, limit - used), overdue, problems };
  }

  /** Batang pemakaian limit kecil untuk tabel. */
  function limitBar(used, limit) {
    if (limit === null) return '<span class="muted">tanpa batas</span>';
    if (limit === 0) return '<span class="badge badge-red">tidak boleh tempo</span>';
    const pct = Math.min(100, (used / limit) * 100);
    const color = used > limit ? 'var(--danger)' : pct >= 80 ? 'var(--warning)' : 'var(--success)';
    return `<div style="min-width:120px"><div style="height:6px;background:#f3f4f6;border-radius:3px"><div style="height:100%;width:${pct}%;background:${color};border-radius:3px"></div></div>
      <div style="font-size:11px;margin-top:2px" class="${used > limit ? 'text-red' : 'muted'}">${used > limit ? 'lewat ' + rupiah(used - limit) : Math.round(pct) + '% dari ' + rupiah(limit)}</div></div>`;
  }
  /** 0812-3456 / +62 812 / 812... -> 62812... */
  function normPhone(v) {
    let d = String(v || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d;
  }
  const validPhone = (p) => /^\d{9,15}$/.test(p);
  const fmtPhone = (p) => (p ? '+' + p : '');
  const waUrl = (phone, text) => 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
  function openWa(phone, text) {
    // tanpa 'noopener' di fitur: dengan itu window.open selalu mengembalikan null
    const w = window.open(waUrl(phone, text), '_blank');
    if (w) w.opener = null;
    else location.href = waUrl(phone, text); // jika pop-up diblokir
  }

  function dueText(d) {
    if (!d.dueDate) return '';
    const late = daysBetween(d.dueDate, today());
    return 'jatuh tempo ' + fmtDate(d.dueDate) + (late > 0 ? ` (terlambat ${late} hari)` : late === 0 ? ' (hari ini)' : ` (${-late} hari lagi)`);
  }

  /** Isi template pesan pengingat untuk satu pelanggan dan satu/lebih dokumen. */
  function reminderText(party, docs, template) {
    const tpl = template ?? state.settings.waTemplate ?? DEFAULT_WA_TEMPLATE;
    const totalRem = docs.reduce((a, d) => a + remainingOf(d), 0);
    const first = docs[0] || {};
    const map = {
      nama: party || 'Bapak/Ibu',
      bisnis: state.settings.name || '',
      rincian: docs.map((d) => `• ${d.no} — sisa ${rupiah(remainingOf(d))}${d.dueDate ? ', ' + dueText(d) : ''}`).join('\n'),
      total_sisa: rupiah(totalRem),
      no: docs.map((d) => d.no).join(', '),
      jatuh_tempo: first.dueDate ? fmtDate(first.dueDate) : '-',
      info_bayar: state.settings.payInfo ? 'Pembayaran dapat ditransfer ke:\n' + state.settings.payInfo : '',
      telepon: state.settings.phone || '',
    };
    return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in map ? map[k] : m)).replace(/\n{3,}/g, '\n\n').trim();
  }

  function markReminded(docs) {
    const t = today();
    docs.forEach((d) => { d.reminders = d.reminders || []; d.reminders.push(t); });
  }
  const lastReminder = (d) => (d.reminders && d.reminders.length ? d.reminders[d.reminders.length - 1] : '');

  /** Ringkasan laba rugi untuk rentang tanggal (inklusif). */
  function profitLoss(from, to) {
    const inRange = (d) => (!from || d >= from) && (!to || d <= to);
    const sales = state.sales.filter((s) => inRange(s.date));
    const grossSales = sales.reduce((s, x) => s + x.total, 0);
    // Retur penjualan mengurangi pendapatan; barang yang kembali ke stok mengurangi HPP
    const rets = state.returns.filter((r) => r.kind === 'sale' && inRange(r.date));
    const salesReturns = rets.reduce((a, r) => a + r.total, 0);
    const revenue = grossSales - salesReturns;
    const cogs = sales.reduce((s, x) => s + x.items.reduce((a, i) => a + i.cost * i.qty, 0), 0)
      - rets.filter((r) => r.restock).reduce((a, r) => a + r.items.reduce((b, i) => b + i.cost * i.qty, 0), 0);
    const txs = state.transactions.filter((t) => inRange(t.date));
    const otherIncome = {};
    const expenses = {};
    txs.forEach((t) => {
      if (t.type === 'income' && !NON_PL.has(t.category)) {
        otherIncome[t.category] = (otherIncome[t.category] || 0) + t.amount;
      }
      if (t.type === 'expense' && !NON_PL.has(t.category)) {
        expenses[t.category] = (expenses[t.category] || 0) + t.amount;
      }
    });
    const totalOther = Object.values(otherIncome).reduce((a, b) => a + b, 0);
    const totalExp = Object.values(expenses).reduce((a, b) => a + b, 0);
    const gross = revenue - cogs;
    // Selisih persediaan dari opname/penyesuaian (lebih = untung, kurang/rusak/hilang = rugi)
    const stockDiff = round2(state.movements.filter((m) => m.value && inRange(m.date) && (m.type === 'adj-in' || m.type === 'adj-out'))
      .reduce((a, m) => a + (m.type === 'adj-in' ? m.value : -m.value), 0));
    const cashIn = txs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
    const cashOut = txs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
    return { grossSales, salesReturns, revenue, cogs, gross, otherIncome, totalOther, expenses, totalExp, stockDiff, net: gross + stockDiff + totalOther - totalExp, salesCount: sales.length, cashIn, cashOut };
  }

  // ---------- Pengguna & hak akses ----------
  // Tanpa pengguna, aplikasi terbuka seperti biasa. Begitu akun Pemilik dibuat, setiap tab browser
  // harus masuk dengan PIN. Catatan: ini pembatasan akses untuk operasional sehari-hari
  // (data tetap tersimpan di browser), bukan pengamanan dari orang yang menguasai perangkat.
  const USER_KEY = STORAGE_KEY + '-user';
  const ROLES = {
    owner: { label: 'Pemilik', pages: '*', perms: ['delete', 'profit', 'allRecap', 'users', 'system'] },
    admin: { label: 'Admin', pages: '*', perms: ['delete', 'profit', 'allRecap'] },
    kasir: { label: 'Kasir', pages: ['kasir', 'member', 'penjualan', 'retur', 'piutang'], perms: [] },
    gudang: { label: 'Staf Gudang', pages: ['produk', 'gudang', 'transfer', 'opname', 'stok', 'kedaluwarsa', 'analisisstok', 'belanja', 'pesanan', 'pembelian', 'retur'], perms: [] },
  };
  const ROLE_DESC = {
    owner: 'Semua menu, kelola pengguna, backup & reset',
    admin: 'Semua menu & pengaturan, kecuali kelola pengguna dan backup/reset',
    kasir: 'Kasir, daftar member, penjualan, retur, terima pembayaran piutang. Tanpa laba & hapus data',
    gudang: 'Barang, gudang, transfer, opname, mutasi, rencana belanja, pembelian, retur. Tanpa hapus data',
  };
  const activeUsers = () => state.users.filter((u) => u.active !== false);
  const usersOn = () => activeUsers().some((u) => u.role === 'owner');
  function currentUser() {
    if (!usersOn()) return null;
    const id = sessionStorage.getItem(USER_KEY);
    return activeUsers().find((u) => u.id === id) || null;
  }
  const who = () => (currentUser() || {}).name || '';
  /** Tanpa pengguna aktif, semua diizinkan. */
  const can = (perm) => { const u = currentUser(); return !usersOn() || (!!u && ROLES[u.role].perms.includes(perm)); };
  const canPage = (page) => { const u = currentUser(); if (!usersOn()) return true; if (!u) return false; const pg = ROLES[u.role].pages; return pg === '*' || pg.includes(page); };
  const homePage = () => { const u = currentUser(); const pg = u ? ROLES[u.role].pages : '*'; return pg === '*' ? 'dashboard' : pg[0]; };
  function hashPin(pin, salt) {
    // cyrb53 — cukup untuk tidak menyimpan PIN apa adanya
    const str = salt + ':' + pin;
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  const validPin = (pin) => /^\d{4,6}$/.test(pin);
  function setPin(u, pin) { u.salt = uid(); u.pin = hashPin(pin, u.salt); }
  const checkPin = (u, pin) => u.pin === hashPin(pin, u.salt);
  function logAct(text) {
    if (!usersOn() && !state.logs.length) return; // log dimulai sejak fitur pengguna aktif
    const d = new Date();
    state.logs.push({ ts: isoDate(d) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2), user: who() || '-', text });
    if (state.logs.length > 3000) state.logs.splice(0, state.logs.length - 3000);
  }
  /** Konfirmasi hapus/batal: hanya pemilik/admin, dan dicatat di log aktivitas. */
  function allowDel(msg) {
    if (!can('delete')) { toast('Hanya Pemilik atau Admin yang boleh menghapus/membatalkan data.', 'error'); return false; }
    if (!confirm(msg)) return false;
    logAct(msg.split('?')[0]);
    return true;
  }

  // Layar kunci
  let lockSel = null, lockPin = '', lockFails = 0, lockUntil = 0;
  function lockApp(reason) {
    if (!usersOn()) return;
    if (currentUser()) logAct(reason || 'Mengunci aplikasi');
    sessionStorage.removeItem(USER_KEY);
    lockSel = null; lockPin = '';
    save();
    closeModal();
    render();
  }
  function showLock() {
    const box = $('#lock');
    const users = activeUsers();
    if (!lockSel || !users.find((u) => u.id === lockSel)) lockSel = users.length === 1 ? users[0].id : null;
    const sel = users.find((u) => u.id === lockSel);
    box.hidden = false;
    box.innerHTML = `<div class="lock-card">
      <div class="lock-brand">${state.settings.logo ? `<img src="${state.settings.logo}" alt="">` : `<span>${initials(state.settings.name)}</span>`}<strong>${esc(state.settings.name)}</strong></div>
      ${sel ? `
        <div class="lock-who"><div class="lock-avatar">${initials(sel.name)}</div><div><strong>${esc(sel.name)}</strong><div class="muted">${ROLES[sel.role].label}</div></div>
          ${users.length > 1 ? '<button class="btn btn-sm" id="lkBack">Ganti</button>' : ''}</div>
        <div class="lock-dots">${[0, 1, 2, 3, 4, 5].map((i) => `<span class="${i < lockPin.length ? 'on' : ''}"></span>`).join('')}</div>
        <div class="lock-msg" id="lkMsg">${lockUntil > Date.now() ? 'Terlalu banyak percobaan. Tunggu sebentar…' : 'Masukkan PIN (4–6 angka), lalu Enter'}</div>
        <div class="lock-pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}</div>
        <button class="link-btn" id="lkForgot">Lupa PIN?</button>` : `
        <div class="muted" style="margin-bottom:12px">Pilih pengguna</div>
        <div class="lock-users">${users.map((u) => `<button data-u="${u.id}"><div class="lock-avatar">${initials(u.name)}</div><strong>${esc(u.name)}</strong><span class="muted">${ROLES[u.role].label}</span></button>`).join('')}</div>`}
    </div>`;
    $$('[data-u]', box).forEach((b) => (b.onclick = () => { lockSel = b.dataset.u; lockPin = ''; showLock(); }));
    if ($('#lkBack', box)) $('#lkBack', box).onclick = () => { lockSel = null; lockPin = ''; showLock(); };
    if ($('#lkForgot', box)) $('#lkForgot', box).onclick = forgotPin;
    $$('[data-k]', box).forEach((b) => (b.onclick = () => lockKey(b.dataset.k)));
  }
  function lockKey(k) {
    const sel = activeUsers().find((u) => u.id === lockSel);
    if (!sel) return;
    if (lockUntil > Date.now()) return;
    if (k === '⌫') lockPin = lockPin.slice(0, -1);
    else if (k === '✓') return tryLogin(sel);
    else if (/\d/.test(k) && lockPin.length < 6) lockPin += k;
    showLock();
    if (lockPin.length === 6) tryLogin(sel);
  }
  function tryLogin(u) {
    if (checkPin(u, lockPin)) {
      sessionStorage.setItem(USER_KEY, u.id);
      lockFails = 0; lockPin = '';
      u.lastLogin = new Date().toISOString();
      logAct('Masuk');
      save();
      $('#lock').hidden = true;
      lastActive = Date.now();
      if (!canPage(currentPage())) location.hash = homePage();
      render();
      toast('Selamat datang, ' + u.name);
      return;
    }
    lockPin = '';
    lockFails++;
    state.logs.push({ ts: isoDate(new Date()) + ' ' + pad(new Date().getHours(), 2) + ':' + pad(new Date().getMinutes(), 2), user: u.name, text: 'PIN salah' });
    save();
    if (lockFails >= 5) { lockUntil = Date.now() + 30000; lockFails = 0; setTimeout(showLock, 30100); }
    showLock();
    const m = $('#lkMsg');
    if (m && lockUntil <= Date.now()) { m.textContent = 'PIN salah'; m.classList.add('err'); }
    $('.lock-card').classList.add('shake');
  }
  function forgotPin() {
    const owners = activeUsers().filter((u) => u.role === 'owner');
    openModal('Lupa PIN', `
      <p class="muted">Kasir/staf yang lupa PIN: minta Pemilik atau Admin mengatur ulang di <strong>Pengaturan → Pengguna</strong>.</p>
      <p>Pemilik yang lupa PIN: masukkan <strong>kode pemulihan</strong> yang ditampilkan saat fitur pengguna diaktifkan.</p>
      <form id="fp" class="form-grid">
        <div class="full"><label>Akun pemilik</label><select name="u">${owners.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
        <div class="full"><label>Kode pemulihan</label><input name="code" placeholder="XXXX-XXXX" autocomplete="off" required></div>
        <div><label>PIN baru</label><input name="pin" type="password" inputmode="numeric" maxlength="6" required></div>
        <div><label>Ulangi PIN baru</label><input name="pin2" type="password" inputmode="numeric" maxlength="6" required></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Atur Ulang PIN</button></div>
      </form>`, (root) => {
      $('#fp', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const code = fd.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!state.recovery || hashPin(code, 'recovery') !== state.recovery) return toast('Kode pemulihan salah.', 'error');
        if (!validPin(fd.pin)) return toast('PIN harus 4–6 angka.', 'error');
        if (fd.pin !== fd.pin2) return toast('PIN tidak sama.', 'error');
        const u = owners.find((x) => x.id === fd.u);
        setPin(u, fd.pin);
        state.logs.push({ ts: isoDate(new Date()), user: u.name, text: 'PIN pemilik diatur ulang dengan kode pemulihan' });
        save(); closeModal(); lockSel = u.id; showLock(); toast('PIN baru tersimpan. Silakan masuk.');
      };
    });
  }
  function newRecoveryCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c = '';
    const rnd = new Uint32Array(8);
    crypto.getRandomValues(rnd);
    rnd.forEach((n) => (c += chars[n % chars.length]));
    state.recovery = hashPin(c, 'recovery');
    return c.slice(0, 4) + '-' + c.slice(4);
  }
  function showRecovery(code) {
    openModal('Simpan Kode Pemulihan', `
      <p>Jika Pemilik lupa PIN, aplikasi hanya bisa dibuka kembali dengan kode ini. <strong>Catat dan simpan di tempat aman</strong> — kode tidak akan ditampilkan lagi.</p>
      <div class="recovery-code">${code}</div>
      <div class="form-actions"><button class="btn" id="rcCopy">Salin</button><button class="btn btn-primary" data-close>Sudah saya catat</button></div>`,
    (root) => { $('#rcCopy', root).onclick = () => { navigator.clipboard && navigator.clipboard.writeText(code); toast('Kode disalin'); }; });
  }

  // Kunci otomatis saat tidak aktif
  let lastActive = Date.now();
  ['mousedown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => (lastActive = Date.now()), true));
  setInterval(() => {
    const m = num(state.settings.autoLockMin);
    if (m > 0 && currentUser() && Date.now() - lastActive > m * 60000) lockApp('Terkunci otomatis (tidak aktif ' + m + ' menit)');
  }, 15000);

  function userMenu() {
    const u = currentUser();
    if (!u) return;
    openModal('Akun: ' + u.name, `
      <p class="muted">${ROLES[u.role].label} · ${esc(ROLE_DESC[u.role])}</p>
      <form id="cp" class="form-grid">
        <div class="full"><strong>Ganti PIN</strong></div>
        <div class="full"><label>PIN lama</label><input name="old" type="password" inputmode="numeric" maxlength="6" required></div>
        <div><label>PIN baru</label><input name="pin" type="password" inputmode="numeric" maxlength="6" required></div>
        <div><label>Ulangi PIN baru</label><input name="pin2" type="password" inputmode="numeric" maxlength="6" required></div>
        <div class="full form-actions"><button type="button" class="btn" id="umLock">🔒 Kunci Sekarang</button><button class="btn btn-primary">Simpan PIN</button></div>
      </form>`, (root) => {
      $('#umLock', root).onclick = () => lockApp();
      $('#cp', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        if (!checkPin(u, fd.old)) return toast('PIN lama salah.', 'error');
        if (!validPin(fd.pin)) return toast('PIN harus 4–6 angka.', 'error');
        if (fd.pin !== fd.pin2) return toast('PIN baru tidak sama.', 'error');
        setPin(u, fd.pin); logAct('Mengganti PIN sendiri'); save(); closeModal(); toast('PIN diganti');
      };
    });
  }

  /** Kartu pengaturan pengguna (hanya pemilik, atau siapa saja saat fitur belum aktif). */
  function usersCard() {
    if (!usersOn()) return `<div class="card" id="usersCard">
      <h3>👥 Pengguna &amp; Hak Akses</h3>
      <p class="muted">Saat ini aplikasi terbuka tanpa login. Aktifkan agar karyawan masuk dengan PIN masing-masing, menu dibatasi sesuai peran, dan setiap transaksi tercatat atas nama siapa.</p>
      <ul class="muted" style="font-size:13px;padding-left:18px;margin:0 0 12px">${Object.keys(ROLES).map((r) => `<li><strong>${ROLES[r].label}</strong>: ${esc(ROLE_DESC[r])}</li>`).join('')}</ul>
      <form id="ownerForm" class="form-grid">
        <div class="full"><label>Nama Anda (Pemilik)</label><input name="name" required value="${esc(state.settings.signName || '')}"></div>
        <div><label>PIN (4–6 angka)</label><input name="pin" type="password" inputmode="numeric" maxlength="6" required></div>
        <div><label>Ulangi PIN</label><input name="pin2" type="password" inputmode="numeric" maxlength="6" required></div>
        <div class="full form-actions"><button class="btn btn-primary">🔐 Aktifkan Login Pengguna</button></div>
      </form></div>`;
    if (!can('users')) return '';
    const me = currentUser();
    return `<div class="card" id="usersCard" style="grid-column:1/-1">
      <div class="toolbar"><h3 style="margin:0">👥 Pengguna &amp; Hak Akses</h3><span class="spacer"></span>
        <button class="btn btn-sm" id="logBtn">📜 Log Aktivitas</button><button class="btn btn-primary btn-sm" id="addUser">+ Tambah Pengguna</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Nama</th><th>Peran</th><th>Akses</th><th>Terakhir masuk</th><th>Status</th><th></th></tr></thead>
        <tbody>${state.users.map((u) => `<tr><td><strong>${esc(u.name)}</strong>${me && u.id === me.id ? ' <span class="badge badge-blue">Anda</span>' : ''}</td>
          <td>${ROLES[u.role].label}</td><td class="muted" style="font-size:12px;white-space:normal;max-width:340px">${esc(ROLE_DESC[u.role])}</td>
          <td>${u.lastLogin ? fmtDate(u.lastLogin.slice(0, 10)) + ' ' + u.lastLogin.slice(11, 16) : '<span class="muted">belum</span>'}</td>
          <td>${u.active === false ? '<span class="badge badge-gray">Nonaktif</span>' : '<span class="badge badge-green">Aktif</span>'}</td>
          <td class="actions"><button class="btn btn-sm" data-uedit="${u.id}">Edit</button>${me && u.id === me.id ? '' : `<button class="btn btn-sm" data-udel="${u.id}">Hapus</button>`}</td></tr>`).join('')}</tbody>
      </table></div>
      <form id="lockForm" class="toolbar mt">
        <label style="margin:0">Kunci otomatis jika tidak aktif</label>
        <select name="autoLockMin">${[[0, 'Tidak pernah'], [5, '5 menit'], [10, '10 menit'], [15, '15 menit'], [30, '30 menit'], [60, '1 jam']].map(([v, l]) => `<option value="${v}" ${num(state.settings.autoLockMin) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span class="spacer"></span>
        <button type="button" class="btn btn-sm" id="newRecovery">Buat Kode Pemulihan Baru</button>
        <button type="button" class="btn btn-sm btn-danger" id="usersOff">Matikan Login</button>
      </form>
      <p class="muted" style="font-size:12px;margin:8px 0 0">Login ini membatasi akses karyawan di perangkat bersama. Data tetap tersimpan di browser, jadi tetap lakukan backup berkala.</p>
    </div>`;
  }
  function bindUsersCard(el) {
    const of = $('#ownerForm', el);
    if (of) of.onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      if (!fd.name.trim()) return toast('Isi nama.', 'error');
      if (!validPin(fd.pin)) return toast('PIN harus 4–6 angka.', 'error');
      if (fd.pin !== fd.pin2) return toast('PIN tidak sama.', 'error');
      const u = { id: uid(), name: fd.name.trim(), role: 'owner', active: true, lastLogin: new Date().toISOString() };
      setPin(u, fd.pin);
      state.users = [u];
      const code = newRecoveryCode();
      sessionStorage.setItem(USER_KEY, u.id);
      logAct('Mengaktifkan login pengguna');
      save(); render(); showRecovery(code);
    };
    if (!$('#addUser', el)) return;
    $('#addUser', el).onclick = () => userForm();
    $('#logBtn', el).onclick = () => logModal();
    $$('[data-uedit]', el).forEach((b) => (b.onclick = () => userForm(state.users.find((u) => u.id === b.dataset.uedit))));
    $$('[data-udel]', el).forEach((b) => (b.onclick = () => {
      const u = state.users.find((x) => x.id === b.dataset.udel);
      if (u.role === 'owner' && activeUsers().filter((x) => x.role === 'owner' && x.id !== u.id).length === 0) return toast('Harus ada minimal satu Pemilik aktif.', 'error');
      if (!confirm(`Hapus pengguna ${u.name}? Riwayat transaksinya tetap tercatat atas namanya.`)) return;
      state.users = state.users.filter((x) => x.id !== u.id);
      logAct('Menghapus pengguna ' + u.name);
      save(); render(); toast('Pengguna dihapus');
    }));
    $('#lockForm [name=autoLockMin]', el).onchange = (e) => { state.settings.autoLockMin = num(e.target.value); logAct('Kunci otomatis: ' + e.target.selectedOptions[0].text); save(); toast('Disimpan'); };
    $('#newRecovery', el).onclick = () => { if (confirm('Kode pemulihan lama tidak berlaku lagi. Buat kode baru?')) { const c = newRecoveryCode(); logAct('Membuat kode pemulihan baru'); save(); showRecovery(c); } };
    $('#usersOff', el).onclick = () => {
      if (!confirm('Matikan login? Semua akun pengguna dihapus dan aplikasi terbuka tanpa PIN. Riwayat "dicatat oleh" dan log tetap tersimpan.')) return;
      logAct('Mematikan login pengguna');
      state.users = []; state.recovery = '';
      sessionStorage.removeItem(USER_KEY);
      save(); render(); toast('Login pengguna dimatikan');
    };
  }
  function userForm(u) {
    const isNew = !u;
    const me = currentUser();
    openModal(isNew ? 'Tambah Pengguna' : 'Edit Pengguna', `
      <form id="uf" class="form-grid">
        <div class="full"><label>Nama</label><input name="name" value="${esc(u ? u.name : '')}" required></div>
        <div class="full"><label>Peran</label><select name="role" ${u && me && u.id === me.id ? 'disabled' : ''}>${Object.keys(ROLES).map((r) => `<option value="${r}" ${(u ? u.role : 'kasir') === r ? 'selected' : ''}>${ROLES[r].label} — ${esc(ROLE_DESC[r])}</option>`).join('')}</select></div>
        <div><label>${isNew ? 'PIN (4–6 angka)' : 'PIN baru (kosongkan jika tetap)'}</label><input name="pin" type="password" inputmode="numeric" maxlength="6" ${isNew ? 'required' : ''}></div>
        <div><label>Ulangi PIN</label><input name="pin2" type="password" inputmode="numeric" maxlength="6" ${isNew ? 'required' : ''}></div>
        ${!isNew && !(me && u.id === me.id) ? `<div class="full"><label class="check"><input type="checkbox" name="active" ${u.active !== false ? 'checked' : ''}> Aktif (boleh masuk)</label></div>` : ''}
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#uf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const name = fd.name.trim();
        if (!name) return toast('Isi nama.', 'error');
        if (state.users.some((x) => x !== u && x.name.toLowerCase() === name.toLowerCase())) return toast('Nama pengguna sudah dipakai.', 'error');
        if (fd.pin || isNew) {
          if (!validPin(fd.pin)) return toast('PIN harus 4–6 angka.', 'error');
          if (fd.pin !== fd.pin2) return toast('PIN tidak sama.', 'error');
        }
        const role = fd.role || u.role;
        const active = isNew || (me && u.id === me.id) ? true : !!fd.active;
        if (!isNew && u.role === 'owner' && (role !== 'owner' || !active) && activeUsers().filter((x) => x.role === 'owner' && x.id !== u.id).length === 0) return toast('Harus ada minimal satu Pemilik aktif.', 'error');
        const t = u || { id: uid() };
        Object.assign(t, { name, role, active });
        if (fd.pin) setPin(t, fd.pin);
        if (isNew) state.users.push(t);
        logAct((isNew ? 'Menambah pengguna ' : 'Mengubah pengguna ') + name + ' (' + ROLES[role].label + (active ? '' : ', nonaktif') + (fd.pin && !isNew ? ', PIN diatur ulang' : '') + ')');
        save(); closeModal(); render(); toast('Pengguna disimpan');
      };
    });
  }
  function logModal() {
    const users = [...new Set(state.logs.map((l) => l.user))].sort();
    openModal('Log Aktivitas', `
      <div class="toolbar"><select id="lgU"><option value="">Semua pengguna</option>${users.map((u) => `<option>${esc(u)}</option>`).join('')}</select>
        <input type="search" id="lgQ" placeholder="Cari aktivitas…"><input type="date" id="lgD"><span class="spacer"></span><button class="btn btn-sm" id="lgCsv">⬇ CSV</button></div>
      <div class="table-wrap" style="max-height:55vh;overflow:auto"><table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aktivitas</th></tr></thead><tbody id="lgRows"></tbody></table></div>`,
    (root) => {
      const list = () => {
        const u = $('#lgU', root).value, q = $('#lgQ', root).value.toLowerCase(), d = $('#lgD', root).value;
        return state.logs.filter((l) => (!u || l.user === u) && (!q || l.text.toLowerCase().includes(q)) && (!d || l.ts.startsWith(d))).slice().reverse();
      };
      const draw = () => {
        const rows = list();
        $('#lgRows', root).innerHTML = rows.length ? rows.slice(0, 500).map((l) => `<tr><td style="white-space:nowrap">${esc(l.ts)}</td><td>${esc(l.user)}</td><td style="white-space:normal" class="${/PIN salah/.test(l.text) ? 'text-red' : ''}">${esc(l.text)}</td></tr>`).join('') : '<tr><td colspan="3" class="empty">Belum ada aktivitas.</td></tr>';
      };
      draw();
      ['lgU', 'lgQ', 'lgD'].forEach((id) => $('#' + id, root).addEventListener('input', draw));
      $('#lgCsv', root).onclick = () => downloadFile('log-aktivitas.csv', toCSV([['Waktu', 'Pengguna', 'Aktivitas'], ...list().map((l) => [l.ts, l.user, l.text])]), 'text/csv');
    }, true);
  }

  // ---------- Router ----------
  // ---------- PWA & backup ----------
  const app = { installEvt: null, swReady: false, persisted: null };
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function installApp() {
    if (app.installEvt) {
      app.installEvt.prompt();
      const r = await app.installEvt.userChoice.catch(() => ({}));
      if (r.outcome === 'accepted') { app.installEvt = null; $('#installBtn').hidden = true; }
      return;
    }
    toast(isIOS() ? 'Di Safari: ketuk tombol Bagikan (⬆), lalu pilih "Tambah ke Layar Utama".' : 'Buka menu browser (⋮), lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".');
  }
  const BACKUP_KEY = STORAGE_KEY + '-lastBackup';
  const lastBackup = () => localStorage.getItem(BACKUP_KEY) || '';
  const dataBytes = () => new Blob([localStorage.getItem(STORAGE_KEY) || '']).size;
  const fmtBytes = (b) => (b >= 1048576 ? (b / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' MB' : Math.ceil(b / 1024).toLocaleString('id-ID') + ' KB');
  /** Hari sejak backup terakhir; null bila belum pernah. */
  const backupAge = () => (lastBackup() ? daysBetween(lastBackup().slice(0, 10), today()) : null);
  const hasBusinessData = () => state.sales.length + state.purchases.length + state.transactions.length > 0;

  const pages = {
    dashboard: { title: 'Dashboard', render: renderDashboard },
    produk: { title: 'Data Barang', render: renderProducts },
    stok: { title: 'Mutasi Stok', render: renderStock },
    kedaluwarsa: { title: 'Kedaluwarsa (ED)', render: renderExpiry },
    analisisstok: { title: 'Analisis Stok', render: renderHealth },
    belanja: { title: 'Rencana Belanja', render: renderPlan },
    opname: { title: 'Stok Opname', render: renderOpnames },
    gudang: { title: 'Gudang & Lokasi Stok', render: renderWarehouses },
    transfer: { title: 'Transfer Stok', render: renderTransfers },
    kasir: { title: 'Kasir (POS)', render: renderPOS },
    promo: { title: 'Promo & Diskon Otomatis', render: renderPromos },
    member: { title: 'Member & Poin', render: renderMembers },
    penjualan: { title: 'Penjualan', render: renderSales },
    pembelian: { title: 'Pembelian', render: renderPurchases },
    pesanan: { title: 'Pesanan Pembelian', render: renderOrders },
    retur: { title: 'Retur Penjualan & Pembelian', render: renderReturns },
    keuangan: { title: 'Kas & Keuangan', render: renderFinance },
    piutang: { title: 'Piutang (Tagihan ke Pelanggan)', render: (el) => renderDebts(el, 'receivable') },
    utang: { title: 'Utang (Kewajiban ke Pemasok)', render: (el) => renderDebts(el, 'payable') },
    laporan: { title: 'Laporan', render: renderReports },
    pengaturan: { title: 'Pengaturan', render: renderSettings },
  };

  function currentPage() {
    const p = location.hash.replace('#', '');
    return pages[p] ? p : 'dashboard';
  }

  function render() {
    // Login & hak akses
    if (usersOn() && !currentUser()) { showLock(); return; }
    $('#lock').hidden = true;
    if (!canPage(currentPage())) { location.hash = homePage(); return; }
    $$('#nav a').forEach((a) => (a.hidden = !canPage(a.dataset.page)));
    $$('#nav .nav-group').forEach((g) => {
      let n = g.nextElementSibling, any = false;
      while (n && !n.classList.contains('nav-group')) { if (!n.hidden) any = true; n = n.nextElementSibling; }
      g.hidden = !any;
    });
    const me = currentUser();
    $('#userBox').hidden = !me;
    if (me) $('#userBox').innerHTML = `<button id="userBtn" title="Akun & ganti PIN"><span class="lock-avatar sm">${initials(me.name)}</span><span><strong>${esc(me.name)}</strong><small>${ROLES[me.role].label}</small></span></button><button id="lockBtn" title="Kunci (ganti pengguna)">🔒</button>`;
    if (me) { $('#userBtn').onclick = userMenu; $('#lockBtn').onclick = () => lockApp(); }
    const key = currentPage();
    $('#pageTitle').textContent = pages[key].title;
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === key));
    $('#brandName').textContent = state.settings.name || 'Bisnis Saya';
    $('#brandLogo').innerHTML = state.settings.logo ? `<img src="${state.settings.logo}" alt="">` : initials(state.settings.name);
    $('#brandLogo').classList.toggle('has-img', !!state.settings.logo);
    document.title = pages[key].title + ' · ' + (state.settings.name || 'Manajemen Bisnis');
    $('#content').innerHTML = '';
    pages[key].render($('#content'));
    $('#sidebar').classList.remove('open');
    const lateCount = (kind) => openDocs(kind).filter((x) => x.d.dueDate && x.d.dueDate < today()).length || '';
    $('#cntRec').textContent = lateCount('receivable');
    $('#cntPay').textContent = lateCount('payable');
    $('#cntLow').textContent = lowStock().length || '';
    $('#cntExp').textContent = expCount() || '';
    $('#cntPo').textContent = state.orders.filter(orderLate).length || '';
  }

  // =========================================================
  // DASHBOARD
  // =========================================================
  function renderDashboard(el) {
    const m = monthKey(today());
    const pl = profitLoss(m + '-01', m + '-31');
    const low = lowStock();

    // 6 bulan terakhir arus kas
    const months = [];
    const d = new Date();
    for (let i = 5; i >= 0; i--) {
      const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
      months.push(x.getFullYear() + '-' + pad(x.getMonth() + 1, 2));
    }
    const flows = months.map((k) => {
      const txs = state.transactions.filter((t) => monthKey(t.date) === k);
      return {
        k,
        inc: txs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0),
        exp: txs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0),
      };
    });
    const maxFlow = Math.max(1, ...flows.map((f) => Math.max(f.inc, f.exp)));

    const dueInfo = (kind) => {
      const late = openDocs(kind).filter((x) => x.d.dueDate && x.d.dueDate < today());
      return late.length ? `<span class="text-red">${late.length} jatuh tempo (${rupiah(late.reduce((a, x) => a + remainingOf(x.d), 0))})</span>` : 'Tidak ada yang terlambat';
    };
    const upcoming = openDocs('receivable').map((x) => Object.assign({ kind: 'receivable' }, x))
      .concat(openDocs('payable').map((x) => Object.assign({ kind: 'payable' }, x)))
      .filter((x) => x.d.dueDate).sort((a, b) => a.d.dueDate.localeCompare(b.d.dueDate)).slice(0, 6);
    const recent = [...state.transactions].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 6);

    const bAge = backupAge();
    const remind = can('system') && hasBusinessData() && (bAge === null || bAge >= 7);
    const er = canPage('kedaluwarsa') ? expiryRows().rows : [];
    const erExp = er.filter((r) => r.days < 0).length, erSoon = er.filter((r) => expState(r.days) === 'soon').length;
    el.innerHTML = `
      ${erExp || erSoon ? `<div class="backup-remind exp-remind"><span>⏳ ${erExp ? `<strong>${erExp} batch sudah kedaluwarsa</strong>${erSoon ? ' dan ' : '.'}` : ''}${erSoon ? `${erSoon} batch akan kedaluwarsa dalam ${fmtNum(expWarn())} hari.` : ''} Periksa rak & gudang, buat promo, atau buang dari stok.</span><a class="btn btn-sm" href="#kedaluwarsa">Lihat daftar</a></div>` : ''}
      ${remind ? `<div class="backup-remind"><span>💾 ${bAge === null ? 'Data belum pernah di-backup.' : `Backup terakhir ${fmtNum(bAge)} hari lalu.`} Data hanya tersimpan di perangkat ini — backup rutin agar tidak hilang bila browser dibersihkan atau HP rusak.</span><a class="btn btn-sm btn-primary" href="#pengaturan">Backup sekarang</a></div>` : ''}
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Saldo Kas</div><div class="stat-value ${balance() < 0 ? 'text-red' : ''}">${rupiah(balance())}</div><div class="stat-sub">Total kas saat ini</div></div>
        <div class="card"><div class="stat-label">Penjualan Bulan Ini</div><div class="stat-value">${rupiah(pl.revenue)}</div><div class="stat-sub">${pl.salesCount} transaksi</div></div>
        <div class="card"><div class="stat-label">Laba Bersih Bulan Ini</div><div class="stat-value ${pl.net < 0 ? 'text-red' : 'text-green'}">${rupiah(pl.net)}</div><div class="stat-sub">Laba kotor ${rupiah(pl.gross)}</div></div>
        <div class="card"><div class="stat-label">Nilai Persediaan</div><div class="stat-value">${rupiah(inventoryValue())}</div><div class="stat-sub">${state.products.length} jenis barang</div></div>
        <div class="card"><div class="stat-label">Piutang (belum diterima)</div><div class="stat-value">${rupiah(outstanding('receivable'))}</div><div class="stat-sub">${dueInfo('receivable')}</div></div>
        <div class="card"><div class="stat-label">Utang (belum dibayar)</div><div class="stat-value">${rupiah(outstanding('payable'))}</div><div class="stat-sub">${dueInfo('payable')}</div></div>
      </div>

      <div class="grid grid-2 mt">
        <div class="card">
          <div class="toolbar" style="margin-bottom:4px"><h3 style="margin:0">Arus Kas 6 Bulan</h3><span class="spacer"></span>
            <div class="legend"><span class="l-in">Masuk</span><span class="l-out">Keluar</span></div></div>
          <div class="bars">
            ${flows.map((f) => `
              <div class="bar-group" title="${monthName(f.k)}: masuk ${rupiah(f.inc)}, keluar ${rupiah(f.exp)}">
                <div class="bar-pair">
                  <div class="bar in" style="height:${(f.inc / maxFlow) * 100}%"></div>
                  <div class="bar out" style="height:${(f.exp / maxFlow) * 100}%"></div>
                </div>
                <div class="bar-label">${monthName(f.k)}</div>
              </div>`).join('')}
          </div>
        </div>

        <div class="card">
          <div class="toolbar"><h3 style="margin:0">⚠️ Stok Menipis (${low.length})</h3><span class="spacer"></span>${canPage('belanja') ? '<a class="btn btn-sm" href="#belanja">🛍️ Rencana Belanja</a>' : ''}</div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Barang</th><th class="num">Stok</th><th class="num">Minimum</th></tr></thead>
              <tbody>
                ${low.length ? low.slice(0, 8).map((p) => `
                  <tr><td>${esc(p.name)}</td>
                  <td class="num"><span class="badge ${p.stock <= 0 ? 'badge-red' : 'badge-yellow'}">${fmtNum(p.stock)} ${esc(p.unit)}</span></td>
                  <td class="num">${fmtNum(p.minStock)}</td></tr>`).join('')
                  : '<tr><td colspan="3" class="empty">Semua stok aman 👍</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card mt">
        <div class="toolbar"><h3 style="margin:0">📅 Jatuh Tempo Terdekat</h3><span class="spacer"></span><button class="btn btn-sm btn-wa" id="ownerWaBtn">📱 Ringkasan ke WA saya</button><a class="btn btn-sm" href="#piutang">Piutang</a><a class="btn btn-sm" href="#utang">Utang</a></div>
        ${upcoming.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Jatuh Tempo</th><th>Jenis</th><th>No.</th><th>Pihak</th><th class="num">Sisa</th><th>Status</th></tr></thead>
          <tbody>${upcoming.map((x) => `<tr><td>${fmtDate(x.d.dueDate)}</td>
            <td><span class="badge ${x.kind === 'receivable' ? 'badge-green' : 'badge-yellow'}">${x.kind === 'receivable' ? 'Piutang' : 'Utang'}</span></td>
            <td>${esc(x.d.no)}</td><td>${esc(x.d.party)}</td><td class="num">${rupiah(remainingOf(x.d))}</td>
            <td><span class="badge ${statusOf(x.d)[1]}">${statusOf(x.d)[0]}</span></td></tr>`).join('')}</tbody></table></div>`
          : '<div class="empty">Tidak ada tagihan berjalan.</div>'}
      </div>

      <div class="card mt">
        <div class="toolbar"><h3 style="margin:0">Transaksi Kas Terakhir</h3><span class="spacer"></span><a class="btn btn-sm" href="#keuangan">Lihat semua</a></div>
        ${txTable(recent, false)}
      </div>`;
    $('#ownerWaBtn').onclick = () => ownerSummary();
  }

  // =========================================================
  // PRODUK
  // =========================================================
  function renderProducts(el) {
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    el.innerHTML = `
      <div class="toolbar">
        <input type="search" id="q" placeholder="Cari nama / SKU...">
        <select id="cat"><option value="">Semua kategori</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        <select id="stockFilter"><option value="">Semua stok</option><option value="low">Stok menipis</option><option value="out">Stok habis</option></select>
        ${multiWh() ? `<select id="whf"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>` : ''}
        <span class="spacer"></span>
        <button class="btn" id="labelBtn" title="Cetak label harga & barcode">🏷 Label</button>
        <button class="btn" id="importBtn" title="Impor dari Excel / CSV">⬆ Impor</button>
        <button class="btn" id="exportBtn" title="Export CSV">⬇ Export</button>
        <button class="btn btn-primary" id="addBtn">+ Barang</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>SKU</th><th>Nama Barang</th><th>Kategori</th><th class="num">Harga Beli</th><th class="num">Harga Jual</th><th class="num">Margin</th><th class="num">Stok</th><th class="num">Nilai Stok</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;

    const draw = () => {
      const q = $('#q').value.toLowerCase();
      const c = $('#cat').value;
      const sf = $('#stockFilter').value;
      const wf = $('#whf') ? $('#whf').value : '';
      const list = state.products.filter((p) =>
        (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q) || (p.barcode || '').includes(q)) &&
        (!c || p.category === c) &&
        (!sf || (sf === 'low' ? stockAt(p, wf) <= p.minStock : stockAt(p, wf) <= 0))
      ).sort((a, b) => a.name.localeCompare(b.name));
      $('#rows').innerHTML = list.length ? list.map((p) => {
        const margin = p.sellPrice ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
        const qty = stockAt(p, wf);
        const badge = qty <= 0 ? 'badge-red' : qty <= p.minStock ? 'badge-yellow' : 'badge-green';
        return `<tr>
          <td>${esc(p.sku)}</td><td style="white-space:normal;min-width:150px"><strong>${esc(p.name)}</strong>${p.trackExp && nearestExp(p, wf) ? `<div style="font-size:11px" class="${nearestExp(p, wf) < today() ? 'text-red' : daysBetween(today(), nearestExp(p, wf)) <= expWarn() ? 'text-amber' : 'muted'}">⏳ ED terdekat ${fmtDate(nearestExp(p, wf))}</div>` : ''}${unitsOf(p).length ? `<div class="muted" style="font-size:11px">${unitsOf(p).map((u) => `1 ${esc(u.name)} = ${fmtNum(u.factor)} ${esc(p.unit)}`).join(' · ')}</div>` : ''}</td><td style="white-space:normal">${esc(p.category) || '<span class="muted">-</span>'}</td>
          <td class="num">${rupiah(p.buyPrice)}</td><td class="num">${rupiah(p.sellPrice)}${tiersOf(p).length ? `<div class="muted" style="font-size:11px;white-space:normal" title="${esc(tierText(p))}">grosir mulai ${rupiah(tiersOf(p).slice(-1)[0].price)}</div>` : ''}</td>
          <td class="num ${margin < 0 ? 'text-red' : ''}">${margin.toFixed(1)}%</td>
          <td class="num" style="white-space:normal;min-width:110px"><span class="badge ${badge}">${fmtNum(qty)} ${esc(p.unit)}</span>${fmtUnits(p, qty) ? `<div class="muted" style="font-size:11px">${fmtUnits(p, qty)}</div>` : ''}${multiWh() && !wf && p.stock ? `<div class="muted" style="font-size:11px">${stockBreakdown(p)}</div>` : ''}${onOrder(p.id, wf) ? `<div class="text-blue" style="font-size:11px">+${fmtNum(onOrder(p.id, wf))} dipesan</div>` : ''}</td>
          <td class="num">${rupiah(qty * p.buyPrice)}</td>
          <td class="actions">
            <button class="btn btn-sm" data-adj="${p.id}" title="Sesuaikan stok">± Stok</button>
            <button class="btn btn-sm" data-edit="${p.id}">Edit</button>
            <button class="btn btn-sm" data-del="${p.id}">Hapus</button>
          </td></tr>`;
      }).join('') : `<tr><td colspan="9" class="empty">${state.products.length ? 'Tidak ada barang yang cocok.' : 'Belum ada barang. Klik "+ Tambah Barang" untuk memulai.'}</td></tr>`;
    };
    draw();
    ['q', 'cat', 'stockFilter', 'whf'].forEach((id) => $('#' + id) && $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => productForm();
    $('#importBtn').onclick = () => importModal();
    $('#labelBtn').onclick = () => labelModal();
    $('#exportBtn').onclick = () => {
      const whs = multiWh() ? warehouses() : [];
      const rows = [['SKU', 'Barcode', 'Nama', 'Kategori', 'Satuan', 'Harga Beli', 'Harga Jual', 'Stok Total', ...whs.map((w) => 'Stok ' + w.name), 'Stok Minimum', 'Nilai Stok', 'Harga Grosir']];
      state.products.forEach((p) => rows.push([p.sku, p.barcode || '', p.name, p.category, p.unit, p.buyPrice, p.sellPrice, p.stock, ...whs.map((w) => stockAt(p, w.id)), p.minStock, p.stock * p.buyPrice, tiersOf(p).map((t) => t.min + '=' + t.price).join('; ')]));
      downloadFile('data-barang.csv', toCSV(rows), 'text/csv');
    };
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.edit) productForm(product(b.dataset.edit));
      if (b.dataset.adj) adjustForm(product(b.dataset.adj));
      if (b.dataset.del) {
        const p = product(b.dataset.del);
        const used = state.sales.some((s) => s.items.some((i) => i.productId === p.id)) || state.purchases.some((s) => s.items.some((i) => i.productId === p.id));
        if (used) return toast('Barang sudah dipakai di transaksi, tidak bisa dihapus.', 'error');
        if (!allowDel(`Hapus barang "${p.name}"?`)) return;
        state.products = state.products.filter((x) => x.id !== p.id);
        state.movements = state.movements.filter((m) => m.productId !== p.id);
        save(); render(); toast('Barang dihapus');
      }
    };
  }

  // ---------- Barcode (SVG, tanpa pustaka) ----------
  // EAN-13 untuk kode 13 digit yang valid (barcode pabrik), selain itu Code 128 (B, atau C untuk angka genap).
  const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
    + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
    + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
    + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
    + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
    + '114131 311141 411131 211412 211214 211232 2331112').split(' ');
  const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const EAN_P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const eanCheck = (d12) => (10 - (d12.split('').reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10)) % 10;
  const isEan13 = (s) => /^\d{13}$/.test(s) && eanCheck(s.slice(0, 12)) === +s[12];
  /** Kode → deretan modul '1' (batang) / '0' (spasi), tanpa quiet zone. null bila tak bisa dikodekan. */
  function barcodeModules(code) {
    code = String(code || '');
    if (isEan13(code)) {
      const par = EAN_P[+code[0]];
      let m = '101';
      for (let i = 1; i <= 6; i++) m += (par[i - 1] === 'L' ? EAN_L : EAN_G)[+code[i]];
      m += '01010';
      for (let i = 7; i <= 12; i++) m += EAN_L[+code[i]].replace(/./g, (b) => (b === '1' ? '0' : '1'));
      return { type: 'EAN-13', bits: m + '101' };
    }
    if (!code || /[^\x20-\x7e]/.test(code)) return null;
    const useC = /^\d+$/.test(code) && code.length % 2 === 0 && code.length >= 4;
    const vals = useC ? [105, ...code.match(/\d\d/g).map(Number)] : [104, ...[...code].map((ch) => ch.charCodeAt(0) - 32)];
    const check = vals.reduce((a, v, i) => a + v * (i || 1), 0) % 103;
    let bits = '';
    [...vals, check, 106].forEach((v) => { [...C128[v]].forEach((w, i) => { bits += (i % 2 ? '0' : '1').repeat(+w); }); });
    return { type: 'Code 128', bits };
  }
  /** SVG barcode selebar wMm × tinggi hMm (termasuk quiet zone). */
  function barcodeSVG(code, wMm, hMm) {
    const b = barcodeModules(code);
    if (!b) return '';
    const quiet = b.type === 'EAN-13' ? 9 : 10;
    const n = b.bits.length + quiet * 2;
    let x = quiet, rects = '';
    b.bits.replace(/1+|0+/g, (run) => { if (run[0] === '1') rects += `<rect x="${x}" y="0" width="${run.length}" height="1"/>`; x += run.length; return run; });
    return `<svg class="bc" viewBox="0 0 ${n} 1" preserveAspectRatio="none" width="${wMm}mm" height="${hMm}mm" shape-rendering="crispEdges" data-modules="${n}">${rects}</svg>`;
  }
  const moduleMm = (code, wMm) => { const b = barcodeModules(code); return b ? wMm / (b.bits.length + (b.type === 'EAN-13' ? 18 : 20)) : 0; };

  // =========================================================
  // CETAK LABEL HARGA & BARCODE
  // =========================================================
  const LABEL_SIZES = {
    s: { name: 'Kecil 38×25 mm', w: 38, h: 25, bw: 32, bh: 7, title: 7, price: 12 },
    m: { name: 'Sedang 50×30 mm', w: 50, h: 30, bw: 42, bh: 8, title: 8, price: 15 },
    l: { name: 'Label rak 70×38 mm', w: 70, h: 38, bw: 50, bh: 9, title: 9.5, price: 22 },
  };
  const labelOpts = () => Object.assign({ size: 'm', paper: 'a4', barcode: true, grosir: true, store: false, date: false }, state.settings.labels || {});
  /** Kode yang dicetak sebagai barcode: barcode satuan besar, barcode barang, atau SKU (hanya satuan dasar). */
  const labelCode = (p, u) => (fac(u) > 1 ? u.barcode || '' : p.barcode || p.sku || '');
  /** Barcode internal EAN-13 berawalan 20 (rentang untuk pemakaian di dalam toko), dijamin belum dipakai. */
  function newInternalBarcode() {
    const used = new Set();
    state.products.forEach((p) => { if (p.barcode) used.add(p.barcode); unitsOf(p).forEach((u) => u.barcode && used.add(u.barcode)); });
    for (let n = (state.settings.labelSeq || 0) + 1; ; n++) {
      const d12 = '20' + String(n).padStart(10, '0');
      const code = d12 + eanCheck(d12);
      if (!used.has(code)) { state.settings.labelSeq = n; return code; }
    }
  }
  function labelHTML(p, u, o) {
    const z = LABEL_SIZES[o.size] || LABEL_SIZES.m;
    const code = labelCode(p, u);
    const base = fac(u) === 1;
    const tiers = base && o.grosir && o.size !== 's' ? tiersOf(p) : [];
    const bar = o.barcode && code ? barcodeSVG(code, z.bw, z.bh) : '';
    const extras = (o.store ? 1 : 0) + (o.date ? 1 : 0) + (tiers.length ? 1 : 0) + (o.barcode ? 1 : 0);
    const lines = o.size === 's' || (o.size === 'm' && extras >= 3) ? 1 : 2;
    return `<div class="plabel plabel-${o.size}" style="width:${z.w}mm;height:${z.h}mm">
      ${o.store ? `<div class="pl-store">${esc(state.settings.name)}</div>` : ''}
      <div class="pl-name" style="font-size:${z.title}pt;-webkit-line-clamp:${lines}">${esc(p.name)}${base ? '' : ` <span class="pl-unit">(${esc(u.name)} isi ${fmtNum(u.factor)})</span>`}</div>
      <div class="pl-price" style="font-size:${z.price}pt">${rupiah(unitPrice(p, u, 1))}<small>/${esc(u.name)}</small></div>
      ${tiers.length ? `<div class="pl-tier">${tiers.slice(0, o.size === 'l' ? 3 : 2).map((t) => `≥${fmtNum(t.min)}: ${rupiah(t.price)}`).join(' · ')}</div>` : ''}
      ${bar ? `<div class="pl-bar">${bar}<div class="pl-code">${esc(code)}</div></div>` : o.barcode ? '<div class="pl-code pl-nocode">tanpa barcode</div>' : ''}
      ${o.date ? `<div class="pl-date">${fmtDate(today())}</div>` : ''}
    </div>`;
  }
  function labelPrintCss(o) {
    const z = LABEL_SIZES[o.size] || LABEL_SIZES.m;
    return o.paper === 'roll'
      ? `@page { size: ${z.w}mm ${z.h}mm; margin: 0; } #printRoot .label-sheet { display: block; } #printRoot .plabel { break-after: page; page-break-after: always; border: 0; margin: 0; }`
      : '@page { size: A4; margin: 8mm; } #printRoot .label-sheet { display: flex; flex-wrap: wrap; align-content: flex-start; } #printRoot .plabel { border: 0.2mm dashed #999; }';
  }

  /** Modal pilih barang, jumlah & ukuran label, lalu cetak. preset: [{ productId, unit, qty }] */
  function labelModal(preset) {
    const o = labelOpts();
    const rows = [];
    state.products.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((p) => [unitDef(p), ...unitsOf(p)].forEach((u) => rows.push({ key: p.id + '|' + u.name, p, u })));
    const qty = new Map();
    (preset || []).forEach((x) => { const p = product(x.productId); if (p && x.qty > 0) { const k = p.id + '|' + (x.unit || p.unit); qty.set(k, (qty.get(k) || 0) + Math.ceil(x.qty)); } });
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    openModal('Cetak Label Harga & Barcode', `<div id="lbBox" class="lb-box">
      <div class="lb-left">
        <div class="toolbar" style="margin-bottom:8px">
          <input type="search" id="lbQ" placeholder="Cari nama / SKU / barcode..." style="flex:1;min-width:150px">
          <select id="lbCat"><option value="">Semua kategori</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        </div>
        <div class="toolbar" style="margin-bottom:6px;gap:6px">
          <label class="inline"><input type="checkbox" id="lbSel"> Hanya yang dipilih</label>
          <span class="spacer"></span>
          <button type="button" class="btn btn-sm" id="lbAll" title="Beri 1 label untuk semua baris yang tampil">+1 semua</button>
          <button type="button" class="btn btn-sm" id="lbStock" title="Jumlah label = stok (dalam satuan baris itu)">= stok</button>
          <button type="button" class="btn btn-sm" id="lbClear">Kosongkan</button>
        </div>
        <div class="lb-list" id="lbList"></div>
      </div>
      <div class="lb-right">
        <div class="form-grid" style="grid-template-columns:1fr 1fr">
          <div><label>Ukuran label</label><select id="lbSize">${Object.entries(LABEL_SIZES).map(([k, z]) => `<option value="${k}" ${k === o.size ? 'selected' : ''}>${z.name}</option>`).join('')}</select></div>
          <div><label>Kertas</label><select id="lbPaper"><option value="a4" ${o.paper === 'a4' ? 'selected' : ''}>A4 (potong sendiri)</option><option value="roll" ${o.paper === 'roll' ? 'selected' : ''}>Printer label / roll</option></select></div>
        </div>
        <div class="pick-list" style="margin:8px 0">
          <label><input type="checkbox" id="lbBarcode" ${o.barcode ? 'checked' : ''}> Barcode</label>
          <label><input type="checkbox" id="lbGrosir" ${o.grosir ? 'checked' : ''}> Harga grosir</label>
          <label><input type="checkbox" id="lbStore" ${o.store ? 'checked' : ''}> Nama toko</label>
          <label><input type="checkbox" id="lbDate" ${o.date ? 'checked' : ''}> Tanggal cetak</label>
        </div>
        <div class="muted" style="font-size:12px" id="lbInfo"></div>
        <div class="lb-preview" id="lbPrev"></div>
        <div class="form-actions" style="margin-top:10px">
          <button type="button" class="btn" id="lbGen" hidden></button>
          <span class="spacer"></span>
          <button type="button" class="btn btn-primary" id="lbPrint">🖨 Cetak</button>
        </div>
      </div>
    </div>`, (root) => {
      const box = $('#lbBox', root);
      const opts = () => ({ size: $('#lbSize', box).value, paper: $('#lbPaper', box).value, barcode: $('#lbBarcode', box).checked, grosir: $('#lbGrosir', box).checked, store: $('#lbStore', box).checked, date: $('#lbDate', box).checked });
      const visible = () => {
        const q = $('#lbQ', box).value.trim().toLowerCase();
        const c = $('#lbCat', box).value;
        const onlySel = $('#lbSel', box).checked;
        return rows.filter((r) => (!c || r.p.category === c) && (!onlySel || qty.get(r.key) > 0) &&
          (!q || r.p.name.toLowerCase().includes(q) || (r.p.sku || '').toLowerCase().includes(q) || labelCode(r.p, r.u).toLowerCase().includes(q)));
      };
      const chosen = () => rows.filter((r) => qty.get(r.key) > 0);
      const drawList = () => {
        const list = visible();
        $('#lbList', box).innerHTML = list.length ? list.slice(0, 300).map((r) => {
          const code = labelCode(r.p, r.u);
          const n = qty.get(r.key) || 0;
          return `<div class="lb-row ${n ? 'on' : ''}" data-k="${esc(r.key)}">
            <div class="lb-name"><strong>${esc(r.p.name)}</strong>${fac(r.u) > 1 ? ` <span class="badge">${esc(r.u.name)}</span>` : ''}
              <div class="muted">${rupiah(unitPrice(r.p, r.u, 1))}/${esc(r.u.name)} · ${code ? esc(code) : '<span class="text-red">belum ada barcode</span>'}</div></div>
            <div class="lb-qty"><button type="button" class="btn btn-sm" data-d="-1">−</button><input type="number" min="0" step="1" value="${n || ''}" placeholder="0"><button type="button" class="btn btn-sm" data-d="1">+</button></div>
          </div>`;
        }).join('') + (list.length > 300 ? `<div class="muted" style="padding:6px">…${list.length - 300} baris lagi, persempit pencarian.</div>` : '')
          : '<div class="empty">Tidak ada barang yang cocok.</div>';
      };
      const drawPrev = () => {
        const o2 = opts();
        const ch = chosen();
        const total = ch.reduce((a, r) => a + qty.get(r.key), 0);
        const z = LABEL_SIZES[o2.size];
        const perPage = Math.floor(194 / z.w) * Math.floor(281 / z.h);
        const noCode = o2.barcode ? ch.filter((r) => !labelCode(r.p, r.u)) : [];
        const thin = o2.barcode ? ch.filter((r) => { const c = labelCode(r.p, r.u); return c && moduleMm(c, z.bw) < 0.19; }) : [];
        $('#lbInfo', box).innerHTML = total
          ? `<strong>${fmtNum(total)} label</strong> dari ${fmtNum(ch.length)} barang${o2.paper === 'a4' ? ` · ±${fmtNum(Math.ceil(total / perPage))} lembar A4 (${perPage} label/lembar)` : ''}`
            + (noCode.length ? `<div class="text-red">${noCode.length} baris belum punya barcode.</div>` : '')
            + (thin.length ? `<div class="text-red">Kode ${thin.map((r) => esc(labelCode(r.p, r.u))).slice(0, 3).join(', ')} terlalu panjang untuk ukuran ini — garis barcode bisa sulit dipindai. Pilih label lebih besar.</div>` : '')
          : 'Isi jumlah label pada barang yang ingin dicetak.';
        $('#lbPrev', box).innerHTML = ch.length ? `<div class="label-sheet">${ch.slice(0, 6).map((r) => labelHTML(r.p, r.u, o2)).join('')}</div>` : '';
        const gen = $('#lbGen', box);
        gen.hidden = !noCode.length;
        gen.textContent = `Buat barcode untuk ${noCode.length} baris`;
        gen.title = 'Membuat kode EAN-13 internal (awalan 20) dan menyimpannya di data barang, agar bisa di-scan di kasir.';
        $('#lbPrint', box).disabled = !total;
      };
      const setQty = (k, n) => { n = Math.max(0, Math.floor(n) || 0); if (n) qty.set(k, n); else qty.delete(k); };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-d]');
        if (b) {
          const row = b.closest('.lb-row');
          setQty(row.dataset.k, (qty.get(row.dataset.k) || 0) + +b.dataset.d);
          $('input', row).value = qty.get(row.dataset.k) || '';
          row.classList.toggle('on', qty.has(row.dataset.k));
          drawPrev();
        }
      });
      box.addEventListener('input', (e) => {
        const row = e.target.closest('.lb-row');
        if (row) { setQty(row.dataset.k, +e.target.value); row.classList.toggle('on', qty.has(row.dataset.k)); drawPrev(); return; }
        if (['lbQ', 'lbCat', 'lbSel'].includes(e.target.id)) drawList();
        else drawPrev();
      });
      $('#lbAll', box).onclick = () => { visible().forEach((r) => setQty(r.key, (qty.get(r.key) || 0) + 1)); drawList(); drawPrev(); };
      $('#lbStock', box).onclick = () => { visible().forEach((r) => setQty(r.key, Math.floor(stockAt(r.p) / fac(r.u) + 1e-9))); drawList(); drawPrev(); };
      $('#lbClear', box).onclick = () => { qty.clear(); drawList(); drawPrev(); };
      $('#lbGen', box).onclick = () => {
        const list = chosen().filter((r) => !labelCode(r.p, r.u));
        if (!list.length || !confirm(`Buat kode barcode internal untuk ${list.length} baris? Kode disimpan di data barang dan bisa langsung di-scan di kasir.`)) return;
        list.forEach((r) => {
          const code = newInternalBarcode();
          if (fac(r.u) > 1) r.u.barcode = code; else r.p.barcode = code;
        });
        logAct(`Membuat ${list.length} barcode internal`);
        save(); drawList(); drawPrev(); toast('Barcode dibuat');
      };
      $('#lbPrint', box).onclick = () => {
        const o2 = opts();
        state.settings.labels = o2; save();
        const html = chosen().map((r) => labelHTML(r.p, r.u, o2).repeat(qty.get(r.key))).join('');
        printHTML(`<div class="label-sheet">${html}</div>`, labelPrintCss(o2));
      };
      drawList(); drawPrev();
      if (preset && preset.length) { $('#lbSel', box).checked = true; drawList(); }
    }, true);
  }


  // =========================================================
  // KEDALUWARSA (ED) PER BATCH
  // =========================================================
  // state.batches = [{ id, productId, warehouseId, exp, qty, date, ref, src }], qty dalam satuan dasar.
  // Sisa tiap batch tidak dicatat pada setiap penjualan, tetapi dihitung dari stok gudang dengan asumsi
  // FEFO (yang ED-nya paling dekat keluar lebih dulu): stok yang ada = batch dengan ED paling jauh.
  // Pengeluaran dari batch tertentu (buang kedaluwarsa, transfer) mengurangi qty batch itu sendiri.
  const expWarn = () => state.settings.expWarnDays || 30;
  function batchesAt(p, wh) {
    let remain = Math.max(0, stockAt(p, wh));
    const out = [];
    state.batches.filter((b) => b.productId === p.id && b.warehouseId === wh && b.qty > 0)
      .sort((a, b) => b.exp.localeCompare(a.exp) || (b.date || '').localeCompare(a.date || ''))
      .forEach((b) => { const left = round2(Math.min(b.qty, remain)); remain = round2(remain - left); if (left > 0) out.push({ b, left }); });
    return { list: out.reverse(), unknown: remain };
  }
  const stockWhs = (p) => Object.keys(p.stocks || {}).filter((w) => stockAt(p, w) > 0);
  /** Sisa batch semua barang ber-ED (urut ED terdekat) + stok yang belum punya tanggal ED. */
  function expiryRows() {
    const rows = [], unknown = [];
    state.products.filter((p) => p.trackExp).forEach((p) => stockWhs(p).forEach((wh) => {
      const r = batchesAt(p, wh);
      r.list.forEach(({ b, left }) => rows.push({ p, wh, b, left, days: daysBetween(today(), b.exp) }));
      if (r.unknown > 0) unknown.push({ p, wh, qty: r.unknown });
    }));
    rows.sort((a, b) => a.b.exp.localeCompare(b.b.exp) || a.p.name.localeCompare(b.p.name));
    return { rows, unknown };
  }
  const expState = (days) => (days < 0 ? 'exp' : days <= expWarn() ? 'soon' : 'ok');
  const expBadge = (days) => days < 0 ? `<span class="badge badge-red">Lewat ${fmtNum(-days)} hari</span>`
    : days === 0 ? '<span class="badge badge-red">Hari ini</span>'
    : `<span class="badge ${days <= expWarn() ? 'badge-yellow' : 'badge-green'}">${fmtNum(days)} hari lagi</span>`;
  /** ED terdekat dari stok yang tersisa (semua gudang atau satu gudang). */
  function nearestExp(p, wh) {
    let best = '';
    (wh ? [wh] : stockWhs(p)).forEach((w) => { const f = batchesAt(p, w).list[0]; if (f && (!best || f.b.exp < best)) best = f.b.exp; });
    return best;
  }
  /** Ambil qty dari batch FEFO (panggil SEBELUM stok dikurangi). */
  function takeBatches(p, wh, qty) {
    const taken = [];
    for (const { b, left } of batchesAt(p, wh).list) {
      if (qty <= 0) break;
      const t = round2(Math.min(left, qty));
      b.qty = round2(b.qty - t); qty = round2(qty - t);
      taken.push({ id: b.id, exp: b.exp, qty: t });
    }
    return taken;
  }
  const expCount = () => expiryRows().rows.filter((r) => expState(r.days) !== 'ok').length;

  function renderExpiry(el) {
    const { rows, unknown } = expiryRows();
    const sum = (k) => { const xs = rows.filter((r) => expState(r.days) === k); return { n: xs.length, val: xs.reduce((a, r) => a + r.left * r.p.buyPrice, 0) }; };
    const ex = sum('exp'), so = sum('soon'), ok = sum('ok');
    const tracked = state.products.filter((p) => p.trackExp).length;
    el.innerHTML = `<div id="expPage">
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Sudah Kedaluwarsa</div><div class="stat-value ${ex.n ? 'text-red' : ''}">${fmtNum(ex.n)} batch</div><div class="stat-sub">Nilai modal ${rupiah(ex.val)}</div></div>
        <div class="card"><div class="stat-label">Kedaluwarsa ≤ ${fmtNum(expWarn())} Hari</div><div class="stat-value" style="${so.n ? 'color:#b45309' : ''}">${fmtNum(so.n)} batch</div><div class="stat-sub">Nilai modal ${rupiah(so.val)}</div></div>
        <div class="card"><div class="stat-label">Aman</div><div class="stat-value">${fmtNum(ok.n)} batch</div><div class="stat-sub">Nilai modal ${rupiah(ok.val)}</div></div>
        <div class="card"><div class="stat-label">Stok Tanpa Tanggal ED</div><div class="stat-value">${fmtNum(unknown.length)}</div><div class="stat-sub">${fmtNum(tracked)} barang dilacak ED</div></div>
      </div>
      <div class="card mt">
        <div class="toolbar">
          <input type="search" id="exQ" placeholder="Cari barang...">
          <select id="exSt"><option value="">Semua status</option><option value="exp">Sudah kedaluwarsa</option><option value="soon">Segera kedaluwarsa</option><option value="ok">Aman</option><option value="none">Belum ada ED</option></select>
          ${multiWh() ? `<select id="exWh"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>` : ''}
          <span class="spacer"></span>
          <label class="inline" title="Batch ditandai 'segera' bila ED tinggal sekian hari">Peringatan ≤ <input type="number" id="exWarn" min="1" max="365" value="${expWarn()}" style="width:64px"> hari</label>
          <button class="btn btn-primary" id="exAdd">+ Catat ED</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Barang</th>${multiWh() ? '<th>Gudang</th>' : ''}<th>Tanggal ED</th><th>Status</th><th class="num">Sisa</th><th class="num">Nilai Modal</th><th>Asal</th><th></th></tr></thead>
          <tbody id="exRows"></tbody>
        </table></div>
        <p class="muted" style="font-size:12px;margin-bottom:0">Sisa per batch dihitung dari stok dengan asumsi barang yang ED-nya paling dekat dijual lebih dulu (FEFO). Aktifkan pelacakan ED di <strong>Data Barang → Edit</strong>, lalu isi kolom ED saat mencatat pembelian.</p>
      </div></div>`;
    const box = $('#expPage', el);
    let cur = [];
    const srcText = (b) => {
      if (b.src === 'purchase') { const inv = state.purchases.find((x) => x.id === b.ref); return inv ? `<a href="#" data-inv="${inv.id}">${esc(inv.no)}</a>` : 'Pembelian'; }
      if (b.src === 'transfer') { const t = state.transfers.find((x) => x.id === b.ref); return t ? esc(t.no) : 'Transfer'; }
      return 'Dicatat manual';
    };
    const draw = () => {
      const q = $('#exQ', box).value.trim().toLowerCase();
      const s = $('#exSt', box).value;
      const w = $('#exWh', box) ? $('#exWh', box).value : '';
      const hit = (p, wh) => (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)) && (!w || wh === w);
      cur = s === 'none' ? [] : rows.filter((r) => hit(r.p, r.wh) && (!s || expState(r.days) === s));
      const unk = !s || s === 'none' ? unknown.filter((u) => hit(u.p, u.wh)) : [];
      const cols = multiWh() ? 8 : 7;
      $('#exRows', box).innerHTML = cur.map((r, i) => `<tr class="${expState(r.days) === 'exp' ? 'row-exp' : ''}">
          <td style="white-space:normal;min-width:150px"><strong>${esc(r.p.name)}</strong><div class="muted" style="font-size:11px">${esc(r.p.sku)}</div></td>
          ${multiWh() ? `<td>${esc(whName(r.wh))}</td>` : ''}
          <td>${fmtDate(r.b.exp)}</td><td>${expBadge(r.days)}</td>
          <td class="num">${fmtNum(r.left)} ${esc(r.p.unit)}${fmtUnits(r.p, r.left) ? `<div class="muted" style="font-size:11px">${fmtUnits(r.p, r.left)}</div>` : ''}</td>
          <td class="num">${rupiah(r.left * r.p.buyPrice)}</td>
          <td style="font-size:13px">${srcText(r.b)}</td>
          <td class="actions">${r.days >= 0 && canPage('promo') ? `<button class="btn btn-sm" data-promo="${i}" title="Buat promo diskon agar cepat terjual sebelum ED">🏷 Promo</button>` : ''}<button class="btn btn-sm" data-wo="${i}" title="Keluarkan dari stok (dibuang/dimusnahkan/dikembalikan)">Buang</button><button class="btn btn-sm" data-ed="${i}">Ubah</button></td></tr>`).join('')
        + unk.map((u) => `<tr>
          <td style="white-space:normal"><strong>${esc(u.p.name)}</strong><div class="muted" style="font-size:11px">${esc(u.p.sku)}</div></td>
          ${multiWh() ? `<td>${esc(whName(u.wh))}</td>` : ''}
          <td class="muted">—</td><td><span class="badge">Belum ada ED</span></td>
          <td class="num">${fmtNum(u.qty)} ${esc(u.p.unit)}</td><td class="num">${rupiah(u.qty * u.p.buyPrice)}</td><td></td>
          <td class="actions"><button class="btn btn-sm" data-add="${u.p.id}|${u.wh}">Catat ED</button></td></tr>`).join('')
        || `<tr><td colspan="${cols}" class="empty">${tracked ? 'Tidak ada batch yang cocok.' : 'Belum ada barang yang dilacak tanggal kedaluwarsanya. Klik "+ Catat ED" atau centang "Lacak tanggal kedaluwarsa" di form barang.'}</td></tr>`;
    };
    draw();
    box.addEventListener('input', (e) => {
      if (e.target.id === 'exWarn') {
        const v = Math.round(num(e.target.value));
        if (v >= 1 && v <= 365) { state.settings.expWarnDays = v; save(); clearTimeout(renderExpiry._t); renderExpiry._t = setTimeout(render, 500); }
        return;
      }
      draw();
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button, a[data-inv]');
      if (!b) return;
      if (b.id === 'exAdd') return batchForm();
      if (b.dataset.inv) { e.preventDefault(); return viewInvoice('purchase', state.purchases.find((x) => x.id === b.dataset.inv)); }
      if (b.dataset.add) { const [pid, wh] = b.dataset.add.split('|'); return batchForm({ productId: pid, warehouseId: wh }); }
      const r = cur[b.dataset.wo ?? b.dataset.ed ?? b.dataset.promo];
      if (!r) return;
      if (b.dataset.wo !== undefined) return writeOffForm(r);
      if (b.dataset.ed !== undefined) return batchForm(null, r);
      if (b.dataset.promo !== undefined) promoForm({ name: ('Cuci ED ' + r.p.name).slice(0, 40), type: 'pct', value: r.days <= 7 ? 30 : 15, scope: 'items', pids: [r.p.id], start: today(), end: r.b.exp });
    });
  }

  /** Catat ED untuk stok yang sudah ada (pre: { productId, warehouseId }) atau ubah tanggal batch (row). */
  function batchForm(pre, row) {
    if (row) {
      const b = row.b;
      openModal('Ubah Batch: ' + row.p.name, `<form id="f" class="form-grid">
        <div class="full muted">Sisa ${fmtNum(row.left)} ${esc(row.p.unit)}${multiWh() ? ' di ' + esc(whName(row.wh)) : ''}. Untuk mengurangi jumlahnya gunakan tombol <strong>Buang</strong> atau penyesuaian stok.</div>
        <div><label>Tanggal kedaluwarsa (ED)</label><input name="exp" type="date" value="${b.exp}" required></div>
        <div class="full form-actions"><button type="button" class="btn" id="bDel" title="Hapus catatan ED; stoknya menjadi 'belum ada ED'">Hapus catatan ED</button><span class="spacer"></span><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
        $('#bDel', root).onclick = () => { if (!confirm('Hapus catatan ED batch ini? Stok barang tidak berubah.')) return; state.batches = state.batches.filter((x) => x !== b); save(); closeModal(); render(); toast('Catatan ED dihapus'); };
        $('#f', root).onsubmit = (e) => { e.preventDefault(); b.exp = e.target.exp.value; logAct(`Mengubah ED ${row.p.name} menjadi ${fmtDate(b.exp)}`); save(); closeModal(); render(); toast('Tanggal ED diperbarui'); };
      });
      return;
    }
    pre = pre || {};
    const prods = state.products.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!prods.length) return toast('Belum ada barang.', 'error');
    openModal('Catat Tanggal Kedaluwarsa', `<form id="f" class="form-grid">
      <div class="full"><label>Barang</label><select name="productId">${prods.map((p) => `<option value="${p.id}" ${p.id === pre.productId ? 'selected' : ''}>${esc(p.name)} (${esc(p.sku)})</option>`).join('')}</select></div>
      ${whSelect('warehouseId', pre.warehouseId || defaultWh(), 'Gudang')}
      <div><label>Tanggal kedaluwarsa (ED)</label><input name="exp" type="date" required></div>
      <div><label>Jumlah</label><input name="qty" type="number" min="0.01" step="any" required></div>
      <div class="full muted" id="bInfo"></div>
      <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
    </form>`, (root) => {
      const f = $('#f', root);
      const whOf = () => (f.warehouseId ? f.warehouseId.value : pre.warehouseId || defaultWh());
      const info = () => {
        const p = product(f.productId.value);
        const r = batchesAt(p, whOf());
        $('#bInfo', root).innerHTML = `Stok ${fmtNum(stockAt(p, whOf()))} ${esc(p.unit)}, <strong>${fmtNum(r.unknown)} ${esc(p.unit)} belum punya ED</strong>.${r.list.length ? ' Sudah tercatat: ' + r.list.map((x) => `${fmtNum(x.left)} ED ${fmtDate(x.b.exp)}`).join(', ') + '.' : ''}`;
        if (!f.qty.value || f.qty.dataset.auto) { f.qty.value = r.unknown || ''; f.qty.dataset.auto = '1'; }
      };
      f.addEventListener('change', (e) => { if (e.target.name !== 'qty' && e.target.name !== 'exp') info(); });
      f.qty.addEventListener('input', () => delete f.qty.dataset.auto);
      info();
      f.onsubmit = (e) => {
        e.preventDefault();
        const p = product(f.productId.value), wh = whOf(), qty = num(f.qty.value);
        const free = batchesAt(p, wh).unknown;
        if (qty > free) return toast(`Stok tanpa ED hanya ${fmtNum(free)} ${p.unit}. Ubah atau hapus batch lama bila tanggalnya salah.`, 'error');
        p.trackExp = true;
        state.batches.push({ id: uid(), productId: p.id, warehouseId: wh, exp: f.exp.value, qty, date: today(), ref: '', src: 'manual' });
        logAct(`Mencatat ED ${p.name}: ${fmtNum(qty)} ${p.unit} s/d ${fmtDate(f.exp.value)}`);
        save(); closeModal(); render(); toast('Tanggal ED dicatat');
      };
    });
  }

  /** Keluarkan stok dari batch tertentu (mis. dibuang karena kedaluwarsa). */
  function writeOffForm(r) {
    openModal('Buang Stok: ' + r.p.name, `<form id="f" class="form-grid">
      <div class="full muted">Batch ED <strong>${fmtDate(r.b.exp)}</strong>, sisa ${fmtNum(r.left)} ${esc(r.p.unit)}${multiWh() ? ' di ' + esc(whName(r.wh)) : ''}. Stok berkurang dan dicatat di Mutasi Stok sebagai penyesuaian keluar (nilai modal ${rupiah(r.p.buyPrice)}/${esc(r.p.unit)}).</div>
      <div><label>Jumlah (${esc(r.p.unit)})</label><input name="qty" type="number" min="0.01" max="${r.left}" step="any" value="${r.left}" required></div>
      <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
      <div class="full"><label>Keterangan</label><input name="note" value="${r.days < 0 ? 'Kedaluwarsa' : 'Dibuang/dikembalikan'} (ED ${fmtDate(r.b.exp)})"></div>
      <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-danger btn-primary">Buang dari stok</button></div>
    </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const q = num(fd.qty);
        if (!(q > 0) || q > r.left + 1e-9) return toast(`Jumlah harus 1–${fmtNum(r.left)}.`, 'error');
        r.b.qty = round2(r.b.qty - q);
        changeStock(r.p, r.wh, -q);
        addMovement(r.p.id, 'adj-out', q, fd.date, '', fd.note || 'Kedaluwarsa', r.wh, { value: round2(q * r.p.buyPrice) });
        logAct(`Membuang ${fmtNum(q)} ${r.p.unit} ${r.p.name} (ED ${fmtDate(r.b.exp)})`);
        save(); closeModal(); render(); toast('Stok dikeluarkan');
      };
    });
  }


  // =========================================================
  // PESANAN PEMBELIAN (SURAT PESANAN) KE PEMASOK
  // =========================================================
  // state.orders = [{ id, no, date, expected, supplier, warehouseId, items: [{ productId, name, unit, factor, qty, price }],
  //   note, closed, closedAt, by }]. Barang diterima lewat faktur pembelian (purchase.orderId); jumlah diterima
  // dihitung dari faktur-faktur itu, jadi menghapus faktur otomatis mengembalikan sisa pesanan.
  const ORDER_ST = { open: ['Dipesan', 'badge-blue'], partial: ['Diterima sebagian', 'badge-yellow'], done: ['Selesai', 'badge-green'], closed: ['Ditutup', 'badge-green'], cancelled: ['Dibatalkan', 'badge'] };
  const receiptsOf = (o) => state.purchases.filter((x) => x.orderId === o.id);
  /** Tiap baris + jumlah diterima (satuan baris) dari faktur penerimaan, dialokasikan per barang. */
  function orderLines(o) {
    const recv = {};
    receiptsOf(o).forEach((inv) => inv.items.forEach((i) => (recv[i.productId] = round2((recv[i.productId] || 0) + bq(i)))));
    const lines = o.items.map((it) => {
      const base = bq(it);
      const take = Math.min(base, recv[it.productId] || 0);
      recv[it.productId] = round2((recv[it.productId] || 0) - take);
      return Object.assign({}, it, { recvBase: take, base });
    });
    lines.forEach((l) => { if (recv[l.productId] > 0) { l.recvBase = round2(l.recvBase + recv[l.productId]); recv[l.productId] = 0; } });
    return lines.map((l) => Object.assign(l, { received: round2(l.recvBase / fac(l)), left: round2(Math.max(0, l.base - l.recvBase) / fac(l)) }));
  }
  function orderStatus(o) {
    const lines = orderLines(o);
    const got = lines.some((l) => l.recvBase > 0);
    if (lines.every((l) => l.left <= 0)) return 'done';
    if (o.closed) return got ? 'closed' : 'cancelled';
    return got ? 'partial' : 'open';
  }
  const orderActive = (o) => ['open', 'partial'].includes(orderStatus(o));
  const orderTotal = (o) => round2(o.items.reduce((a, i) => a + i.qty * i.price, 0));
  const orderLate = (o) => orderActive(o) && o.expected && o.expected < today();
  /** Jumlah (satuan dasar) yang masih dalam pesanan aktif untuk barang ini. */
  function onOrder(pid, wh) {
    let n = 0;
    state.orders.filter((o) => (!wh || o.warehouseId === wh) && orderActive(o)).forEach((o) => orderLines(o).forEach((l) => { if (l.productId === pid) n += l.left * fac(l); }));
    return round2(n);
  }

  function renderOrders(el) {
    el.innerHTML = `<div id="poPage">
      <div class="toolbar">
        <input type="search" id="poQ" placeholder="Cari no. pesanan / pemasok / barang...">
        <select id="poSt"><option value="active">Aktif (belum selesai)</option><option value="">Semua</option><option value="late">Terlambat datang</option><option value="done">Selesai / ditutup</option><option value="cancelled">Dibatalkan</option></select>
        <span class="spacer"></span>
        ${canPage('belanja') ? '<a class="btn" href="#belanja">🛍️ Dari Rencana Belanja</a>' : ''}
        <button class="btn btn-primary" id="poAdd">+ Pesanan Baru</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>No. Pesanan</th><th>Tanggal</th><th>Pemasok</th><th>Perkiraan Datang</th><th class="num">Nilai</th><th>Diterima</th><th>Status</th><th></th></tr></thead>
        <tbody id="poRows"></tbody>
      </table></div></div>`;
    const box = $('#poPage', el);
    const draw = () => {
      const q = $('#poQ', box).value.trim().toLowerCase(), f = $('#poSt', box).value;
      const list = state.orders.filter((o) => {
        const s = orderStatus(o);
        if (f === 'active' && !orderActive(o)) return false;
        if (f === 'late' && !orderLate(o)) return false;
        if (f === 'done' && !['done', 'closed'].includes(s)) return false;
        if (f === 'cancelled' && s !== 'cancelled') return false;
        return !q || o.no.toLowerCase().includes(q) || o.supplier.toLowerCase().includes(q) || o.items.some((i) => i.name.toLowerCase().includes(q));
      }).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
      $('#poRows', box).innerHTML = list.length ? list.map((o) => {
        const s = orderStatus(o), lines = orderLines(o);
        const pct = Math.round(100 * lines.reduce((a, l) => a + Math.min(l.recvBase, l.base), 0) / Math.max(1, lines.reduce((a, l) => a + l.base, 0)));
        return `<tr>
          <td><a href="#" data-view="${o.id}"><strong>${esc(o.no)}</strong></a></td><td>${fmtDate(o.date)}</td>
          <td style="white-space:normal;min-width:150px">${esc(o.supplier)}<div class="muted" style="font-size:12px">${o.items.length} barang${multiWh() ? ' · ke ' + esc(whName(o.warehouseId)) : ''}</div></td>
          <td>${o.expected ? `<span class="${orderLate(o) ? 'text-red' : ''}">${fmtDate(o.expected)}</span>${orderLate(o) ? `<div class="text-red" style="font-size:12px">terlambat ${fmtNum(daysBetween(o.expected, today()))} hari</div>` : ''}` : '<span class="muted">-</span>'}</td>
          <td class="num">${rupiah(orderTotal(o))}</td>
          <td style="min-width:90px"><div class="po-prog"><span style="width:${pct}%"></span></div><div class="muted" style="font-size:12px">${pct}%${receiptsOf(o).length ? ' · ' + receiptsOf(o).length + ' faktur' : ''}</div></td>
          <td><span class="badge ${ORDER_ST[s][1]}">${ORDER_ST[s][0]}</span></td>
          <td class="actions">${orderActive(o) && canPage('pembelian') ? `<button class="btn btn-sm btn-primary" data-recv="${o.id}">📦 Terima</button>` : ''}<button class="btn btn-sm" data-view="${o.id}">Lihat</button></td></tr>`;
      }).join('') : `<tr><td colspan="8" class="empty">${state.orders.length ? 'Tidak ada pesanan yang cocok.' : 'Belum ada pesanan pembelian. Buat dari tombol "+ Pesanan Baru" atau dari Rencana Belanja.'}</td></tr>`;
    };
    draw();
    box.addEventListener('input', draw);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view],[data-recv],#poAdd');
      if (!b) return;
      e.preventDefault();
      if (b.id === 'poAdd') return orderForm();
      const o = state.orders.find((x) => x.id === (b.dataset.view || b.dataset.recv));
      if (b.dataset.recv) return receiveOrder(o);
      viewOrder(o);
    });
  }

  /** Form pesanan baru / ubah. pre: { supplier, warehouseId, items: [{ productId, qty, unit, price }], note } atau pesanan yang ada. */
  function orderForm(pre) {
    const editing = pre && pre.id ? pre : null;
    pre = pre || {};
    const prods = state.products.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!prods.length) return toast('Belum ada barang.', 'error');
    const lb = lastBuys();
    const opts = prods.map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.sku)})</option>`).join('');
    openModal(editing ? 'Ubah Pesanan ' + editing.no : 'Pesanan Pembelian Baru', `
      <form id="f">
        <div class="form-grid">
          <div><label>Pemasok</label><input name="supplier" required value="${esc(pre.supplier || '')}" list="partyList" autocomplete="off" placeholder="Nama pemasok">${partyDatalist('purchase')}</div>
          <div><label>Tanggal pesan</label><input name="date" type="date" value="${pre.date || today()}" required></div>
          <div><label>Perkiraan barang datang</label><input name="expected" type="date" value="${pre.expected || addDays(today(), 3)}"></div>
          ${whSelect('warehouseId', pre.warehouseId || defaultWh(), 'Kirim ke gudang')}
        </div>
        <div class="table-wrap mt"><table class="items-table">
          <thead><tr><th style="width:45%">Barang</th><th class="num">Jumlah</th><th class="num">Perkiraan harga</th><th class="num">Subtotal</th><th></th></tr></thead>
          <tbody id="oitems"></tbody>
        </table></div>
        <button type="button" class="btn btn-sm mt" id="oadd">+ Tambah baris</button>
        <div class="form-grid mt"><div class="full"><label>Catatan untuk pemasok</label><input name="note" value="${esc(pre.note || '')}" placeholder="mis. Mohon kirim pagi hari"></div></div>
        <div class="totals"><div class="grand"><span>Perkiraan total</span><span id="ototal">Rp 0</span></div></div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan Pesanan</button></div>
      </form>`, (root) => {
      const tb = $('#oitems', root);
      const priceOf = (p, u) => { const last = (lb[p.id] || {}).price || {}; return last[u.factor > 1 ? u.name : p.unit] ?? round2(p.buyPrice * u.factor); };
      const addRow = (it) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><select class="pid" required><option value="">— pilih barang —</option>${opts}</select><div class="tier-note"></div></td>
          <td><div class="qty-unit"><input class="qty" type="number" min="0.01" step="any" value="1" style="width:80px" required><select class="unit" hidden></select></div></td>
          <td><input class="price" type="number" min="0" step="any" value="0" style="width:120px"></td>
          <td class="num line">Rp 0</td><td><button type="button" class="icon-btn rm" title="Hapus baris">✕</button></td>`;
        tb.appendChild(tr);
        if (it && product(it.productId)) {
          const p = product(it.productId);
          $('.pid', tr).value = p.id;
          $('.unit', tr).innerHTML = unitOptions(p, unitDef(p, it.unit).name);
          $('.unit', tr).hidden = !unitsOf(p).length;
          $('.qty', tr).value = it.qty;
          $('.price', tr).value = it.price ?? priceOf(p, unitDef(p, it.unit));
          note(tr);
        }
      };
      const note = (tr) => {
        const p = product($('.pid', tr).value);
        if (!p) return;
        const u = unitDef(p, $('.unit', tr).value);
        const oo = onOrder(p.id);
        $('.tier-note', tr).innerHTML = `stok ${fmtNum(p.stock)} ${esc(p.unit)}${u.factor > 1 ? ` · = ${fmtNum(num($('.qty', tr).value) * u.factor)} ${esc(p.unit)}` : ''}${oo && !editing ? ` · <span class="text-amber">sudah dipesan ${fmtNum(oo)} ${esc(p.unit)}</span>` : ''}`;
      };
      const recalc = () => {
        let t = 0;
        $$('tr', tb).forEach((tr) => { const v = num($('.qty', tr).value) * num($('.price', tr).value); $('.line', tr).textContent = rupiah(v); t += v; });
        $('#ototal', root).textContent = rupiah(t);
      };
      (pre.items && pre.items.length ? pre.items : [null]).forEach(addRow);
      recalc();
      $('#oadd', root).onclick = () => { addRow(); };
      tb.addEventListener('change', (e) => {
        const tr = e.target.closest('tr'), p = product($('.pid', tr).value);
        if (e.target.classList.contains('pid')) {
          $('.unit', tr).innerHTML = p ? unitOptions(p, p.unit) : '';
          $('.unit', tr).hidden = !p || !unitsOf(p).length;
        }
        if (p && (e.target.classList.contains('pid') || e.target.classList.contains('unit'))) $('.price', tr).value = priceOf(p, unitDef(p, $('.unit', tr).value));
        note(tr); recalc();
      });
      tb.addEventListener('input', (e) => { const tr = e.target.closest('tr'); if (tr) note(tr); recalc(); });
      tb.addEventListener('click', (e) => { if (e.target.classList.contains('rm') && $$('tr', tb).length > 1) { e.target.closest('tr').remove(); recalc(); } });
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const items = [];
        $$('tr', tb).forEach((tr) => {
          const p = product($('.pid', tr).value), qty = num($('.qty', tr).value);
          if (!p || qty <= 0) return;
          const u = unitDef(p, $('.unit', tr).value);
          const it = { productId: p.id, name: p.name, unit: u.name, qty, price: num($('.price', tr).value) };
          if (u.factor > 1) it.factor = u.factor;
          const same = items.find((x) => x.productId === it.productId && x.unit === it.unit && x.price === it.price);
          if (same) same.qty = round2(same.qty + qty); else items.push(it);
        });
        if (!items.length) return toast('Tambahkan minimal satu barang.', 'error');
        if (fd.expected && fd.expected < fd.date) return toast('Perkiraan datang tidak boleh sebelum tanggal pesan.', 'error');
        const data = { date: fd.date, expected: fd.expected || '', supplier: fd.supplier.trim(), warehouseId: fd.warehouseId || pre.warehouseId || defaultWh(), items, note: fd.note.trim() };
        let o = editing;
        if (o) { Object.assign(o, data); logAct('Mengubah pesanan ' + o.no); }
        else {
          state.counters.order = (state.counters.order || 0) + 1;
          o = Object.assign({ id: uid(), no: 'SP-' + fd.date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.order), by: who() }, data);
          state.orders.push(o);
          logAct(`Membuat pesanan ${o.no} ke ${o.supplier} (${rupiah(orderTotal(o))})`);
        }
        save(); closeModal(); render(); toast('Pesanan ' + o.no + ' tersimpan');
        viewOrder(o);
      };
    }, true);
  }

  /** Buka form pembelian berisi sisa pesanan; faktur yang disimpan tercatat sebagai penerimaan pesanan. */
  function receiveOrder(o) {
    const left = orderLines(o).filter((l) => l.left > 0);
    invoiceForm('purchase', { party: o.supplier, warehouseId: o.warehouseId, note: 'Penerimaan ' + o.no, orderId: o.id,
      items: left.map((l) => ({ productId: l.productId, qty: l.left, unit: l.unit, price: l.price })) });
  }

  function orderWaText(o) {
    const s = state.settings;
    return [
      `Halo ${o.supplier || 'Bapak/Ibu'},`,
      `kami dari *${s.name}* memesan barang berikut (No. ${o.no}):`,
      '',
      ...o.items.map((i, k) => `${k + 1}. ${i.name} — *${fmtNum(i.qty)} ${i.unit}*${i.factor ? ` (isi ${fmtNum(i.factor)})` : ''}`),
      '',
      o.expected ? `Mohon dikirim paling lambat *${fmtDate(o.expected)}*.` : '',
      `Dikirim ke: ${multiWh() ? whName(o.warehouseId) + (warehouse(o.warehouseId)?.address ? ', ' + warehouse(o.warehouseId).address : '') : s.address || s.name}`,
      o.note ? 'Catatan: ' + o.note : '',
      'Mohon konfirmasi ketersediaan & total harganya. Terima kasih 🙏',
    ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
  }

  function orderPrintHTML(o) {
    const s = state.settings, w = warehouse(o.warehouseId) || {};
    return `<div class="print-area">
      <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center">
        <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
          <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}${s.phone ? ' · ' + esc(s.phone) : ''}</span></div></div>
        <div style="text-align:right"><strong style="font-size:16px">SURAT PESANAN</strong><br>${esc(o.no)}<br>${fmtDate(o.date)}</div>
      </div>
      <table class="po-meta"><tr><td>Kepada</td><td><strong>${esc(o.supplier)}</strong>${phoneOf(o.supplier) ? ' · ' + esc(fmtPhone(phoneOf(o.supplier))) : ''}</td></tr>
        <tr><td>Dikirim ke</td><td>${esc(multiWh() ? w.name || '' : s.name)}${(multiWh() ? w.address : s.address) ? ' — ' + esc(multiWh() ? w.address : s.address) : ''}</td></tr>
        ${o.expected ? `<tr><td>Dikirim paling lambat</td><td><strong>${fmtDate(o.expected)}</strong></td></tr>` : ''}</table>
      <table class="op-sheet"><thead><tr><th>No</th><th>SKU</th><th>Barang</th><th class="num">Jumlah</th><th>Satuan</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${o.items.map((i, k) => { const p = product(i.productId) || {}; return `<tr><td>${k + 1}</td><td>${esc(p.sku || '')}</td><td>${esc(i.name)}</td><td class="num">${fmtNum(i.qty)}</td><td>${esc(i.unit)}${i.factor ? ` (isi ${fmtNum(i.factor)})` : ''}</td><td class="num">${rupiah(i.price)}</td><td class="num">${rupiah(i.qty * i.price)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td colspan="6" class="num"><strong>Total</strong></td><td class="num"><strong>${rupiah(orderTotal(o))}</strong></td></tr></tfoot></table>
      ${o.note ? `<p>Catatan: ${esc(o.note)}</p>` : ''}
      <p class="muted" style="font-size:12px">Mohon cantumkan nomor ${esc(o.no)} pada surat jalan / faktur. Harga mengikuti kesepakatan; perubahan harga mohon dikonfirmasi sebelum pengiriman.</p>
      <div class="sign-row" style="grid-template-columns:1fr 1fr">${[['Pemesan', s.signName], ['Pemasok', '']].map(([l, n]) => `<div><div>${l}</div><div style="height:56px">${l === 'Pemesan' && s.signImage ? `<img src="${s.signImage}" alt="" style="max-height:56px">` : ''}</div><div>(${n ? esc(n) : '____________________'})</div></div>`).join('')}</div>
    </div>`;
  }

  function viewOrder(o) {
    const s = orderStatus(o), lines = orderLines(o), recs = receiptsOf(o);
    const active = orderActive(o);
    openModal('Pesanan ' + o.no, `<div id="poView">
      <div class="toolbar" style="margin-bottom:6px"><div><strong style="font-size:16px">${esc(o.supplier)}</strong>
        <div class="muted" style="font-size:13px">Dipesan ${fmtDate(o.date)}${o.by ? ' oleh ' + esc(o.by) : ''}${multiWh() ? ' · kirim ke ' + esc(whName(o.warehouseId)) : ''}${o.expected ? ` · perkiraan datang <span class="${orderLate(o) ? 'text-red' : ''}">${fmtDate(o.expected)}</span>` : ''}</div></div>
        <span class="spacer"></span><span class="badge ${ORDER_ST[s][1]}">${ORDER_ST[s][0]}</span></div>
      ${orderLate(o) ? `<div class="credit-box bad" style="margin-bottom:10px">⚠️ Terlambat ${fmtNum(daysBetween(o.expected, today()))} hari dari perkiraan. Hubungi pemasok atau perbarui tanggalnya.</div>` : ''}
      <div class="table-wrap"><table>
        <thead><tr><th>Barang</th><th class="num">Dipesan</th><th class="num">Diterima</th><th class="num">Sisa</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead>
        <tbody>${lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="num">${fmtNum(l.qty)} ${esc(l.unit)}</td>
          <td class="num ${l.received >= l.qty ? 'text-green' : ''}">${fmtNum(l.received)}</td>
          <td class="num">${l.left > 0 ? `<strong>${fmtNum(l.left)}</strong>` : '<span class="muted">-</span>'}</td>
          <td class="num">${rupiah(l.price)}</td><td class="num">${rupiah(l.qty * l.price)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="5" class="num"><strong>Total pesanan</strong></td><td class="num"><strong>${rupiah(orderTotal(o))}</strong></td></tr></tfoot>
      </table></div>
      ${o.note ? `<p class="muted">Catatan: ${esc(o.note)}</p>` : ''}
      <h4 style="margin:14px 0 6px">Penerimaan barang</h4>
      ${recs.length ? `<div class="pick-list">${recs.map((r) => `<a href="#" data-inv="${r.id}">${esc(r.no)} · ${fmtDate(r.date)} · ${rupiah(r.total)}</a>`).join('')}</div>
        <div class="muted" style="font-size:12px;margin-top:4px">Total faktur ${rupiah(recs.reduce((a, r) => a + r.total, 0))} dari pesanan ${rupiah(orderTotal(o))}</div>` : '<div class="muted">Belum ada barang diterima.</div>'}
      <div class="form-actions" style="flex-wrap:wrap">
        ${active && !recs.length ? '<button class="btn" id="poCancel">Batalkan</button>' : ''}
        ${s === 'partial' ? '<button class="btn" id="poClose" title="Sisa pesanan tidak akan dikirim">Tutup sisa</button>' : ''}
        ${!active && o.closed && s !== 'done' ? '<button class="btn" id="poReopen">Buka lagi</button>' : ''}
        ${!recs.length && can('delete') ? '<button class="btn" id="poDel">Hapus</button>' : ''}
        <span class="spacer"></span>
        ${active && !recs.length ? '<button class="btn" id="poEdit">Ubah</button>' : ''}
        <button class="btn" id="poPrint">🖨 Cetak</button>
        <button class="btn btn-wa" id="poWa">📱 Kirim WA</button>
        ${active && canPage('pembelian') ? '<button class="btn btn-primary" id="poRecv">📦 Terima Barang</button>' : ''}
      </div></div>`, (root) => {
      const box = $('#poView', root);
      const on = (id, fn) => { const b = $('#' + id, box); if (b) b.onclick = fn; };
      on('poPrint', () => printHTML(orderPrintHTML(o)));
      on('poWa', () => planWaModal({ supplier: o.supplier, rows: o.items }, orderWaText(o)));
      on('poRecv', () => receiveOrder(o));
      on('poEdit', () => orderForm(o));
      on('poCancel', () => { if (!confirm(`Batalkan pesanan ${o.no}?`)) return; o.closed = true; o.closedAt = today(); logAct('Membatalkan pesanan ' + o.no); save(); render(); viewOrder(o); });
      on('poClose', () => { if (!confirm('Tutup pesanan? Sisa barang yang belum datang dianggap tidak dikirim.')) return; o.closed = true; o.closedAt = today(); logAct('Menutup sisa pesanan ' + o.no); save(); render(); viewOrder(o); });
      on('poReopen', () => { o.closed = false; delete o.closedAt; save(); render(); viewOrder(o); });
      on('poDel', () => { if (!allowDel(`Hapus pesanan ${o.no}?`)) return; state.orders = state.orders.filter((x) => x !== o); save(); closeModal(); render(); toast('Pesanan dihapus'); });
      box.addEventListener('click', (e) => { const a = e.target.closest('[data-inv]'); if (a) { e.preventDefault(); viewInvoice('purchase', state.purchases.find((x) => x.id === a.dataset.inv)); } });
    }, true);
  }


  // =========================================================
  // ANALISIS STOK: PERPUTARAN, HARI PERSEDIAAN, KELAS ABC
  // =========================================================
  const HEALTH_ST = {
    out: ['Habis', 'badge-red', '#dc2626'],
    fast: ['Segera habis', 'badge-blue', '#2563eb'],
    normal: ['Normal', 'badge-green', '#16a34a'],
    slow: ['Lambat', 'badge-yellow', '#d97706'],
    dead: ['Tidak laku', 'badge-gray', '#6b7280'],
  };
  /**
   * Kondisi stok tiap barang pada `days` hari terakhir. Penjualan bersih (dikurangi retur).
   * Hari persediaan = stok ÷ rata-rata terjual per hari; perputaran = (terjual per tahun) ÷ stok.
   * Kelas ABC dari pendapatan periode: A = penyumbang 80% pertama, B = 15% berikutnya, C = sisanya.
   */
  function stockHealth(days, wh) {
    const slow = state.settings.slowDays || 90, fastDays = 14;
    const from = addDays(today(), -(days - 1)), to = today();
    const vel = salesVelocity(days, wh);
    const rev = {}, prof = {}, lastSale = {}, lastBuy = {};
    salesLines(from, to).forEach((l) => { rev[l.pid] = (rev[l.pid] || 0) + l.revenue; prof[l.pid] = (prof[l.pid] || 0) + l.revenue - l.cogs; });
    state.sales.forEach((s) => { if (wh && s.warehouseId !== wh) return; s.items.forEach((i) => { if ((lastSale[i.productId] || '') < s.date) lastSale[i.productId] = s.date; }); });
    state.purchases.forEach((s) => s.items.forEach((i) => { if ((lastBuy[i.productId] || '') < s.date) lastBuy[i.productId] = s.date; }));
    const rows = state.products.map((p) => {
      const stock = Math.max(0, stockAt(p, wh));
      const avg = vel[p.id] || 0;
      const sold = round2(avg * days);
      const doi = avg > 0 ? stock / avg : null;
      const turn = avg > 0 && stock > 0 ? (avg * 365) / stock : null;
      const st = stock <= 0 ? 'out' : avg <= 0 ? 'dead' : doi > slow ? 'slow' : doi <= fastDays ? 'fast' : 'normal';
      return { p, stock, value: round2(stock * p.buyPrice), avg, sold, doi, turn, st, revenue: round2(rev[p.id] || 0), profit: round2(prof[p.id] || 0),
        lastSale: lastSale[p.id] || '', lastBuy: lastBuy[p.id] || '', abc: 'C' };
    });
    const total = rows.reduce((a, r) => a + Math.max(0, r.revenue), 0);
    let cum = 0;
    rows.filter((r) => r.revenue > 0).sort((a, b) => b.revenue - a.revenue).forEach((r) => {
      r.abc = total > 0 && cum / total < 0.8 ? 'A' : total > 0 && cum / total < 0.95 ? 'B' : 'C';
      cum += r.revenue;
    });
    rows.forEach((r) => { r.share = total > 0 ? Math.max(0, r.revenue) / total : 0; });
    return rows;
  }

  let healthView = { days: 90, wh: '', cat: '', st: '', abc: '', q: '', sort: 'value', all: false };
  function renderHealth(el) {
    const v = healthView;
    if (v.wh && !warehouse(v.wh)) v.wh = '';
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    el.innerHTML = `<div id="hlPage">
      <div class="toolbar">
        <label class="inline">Acuan <select id="hlDays">${[30, 60, 90, 180, 365].map((d) => `<option value="${d}" ${d === v.days ? 'selected' : ''}>${d} hari terakhir</option>`).join('')}</select></label>
        ${multiWh() ? `<select id="hlWh"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}" ${w.id === v.wh ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select>` : ''}
        <label class="inline" title="Barang dianggap lambat bila stoknya cukup lebih dari sekian hari">Lambat bila stok &gt; <input id="hlSlow" type="number" min="15" max="730" value="${state.settings.slowDays || 90}" style="width:68px"> hari</label>
        <span class="spacer"></span>
        <button class="btn btn-sm" id="hlCsv">⬇ CSV</button>
      </div>
      <div id="hlBody"></div></div>`;
    const box = $('#hlPage', el);
    const P = can('profit');
    const draw = () => {
      const rows = stockHealth(v.days, v.wh);
      const totVal = rows.reduce((a, r) => a + r.value, 0);
      const byStatus = Object.keys(HEALTH_ST).map((k) => { const xs = rows.filter((r) => r.st === k); return { k, n: xs.length, val: round2(xs.reduce((a, r) => a + r.value, 0)) }; });
      const stuck = byStatus.filter((x) => x.k === 'dead' || x.k === 'slow').reduce((a, x) => a + x.val, 0);
      const cogsDay = rows.reduce((a, r) => a + r.avg * r.p.buyPrice, 0);
      const doiAll = cogsDay > 0 ? totVal / cogsDay : null;
      const A = rows.filter((r) => r.abc === 'A');
      const aShare = A.reduce((a, r) => a + r.share, 0);
      const fmtDays = (d) => (d === null ? '—' : d >= 999 ? '> 999 hari' : fmtNum(Math.round(d)) + ' hari');
      const q = v.q.trim().toLowerCase();
      let list = rows.filter((r) => (r.stock > 0 || r.avg > 0) && (!v.cat || r.p.category === v.cat) && (!v.st || r.st === v.st) && (!v.abc || r.abc === v.abc)
        && (!q || r.p.name.toLowerCase().includes(q) || (r.p.sku || '').toLowerCase().includes(q)));
      const sorters = {
        value: (a, b) => b.value - a.value,
        doi: (a, b) => (b.doi ?? (b.stock > 0 ? 1e9 : -1)) - (a.doi ?? (a.stock > 0 ? 1e9 : -1)),
        revenue: (a, b) => b.revenue - a.revenue,
        turn: (a, b) => (b.turn ?? -1) - (a.turn ?? -1),
        name: (a, b) => a.p.name.localeCompare(b.p.name),
      };
      list.sort(sorters[v.sort] || sorters.value);
      healthView.rows = list;
      const LIMIT = 30, shown = v.all ? list : list.slice(0, LIMIT);
      $('#hlBody', box).innerHTML = `
        <div class="grid grid-4">
          <div class="card"><div class="stat-label">Nilai Persediaan</div><div class="stat-value">${rupiah(totVal)}</div><div class="stat-sub">${fmtNum(rows.filter((r) => r.stock > 0).length)} barang ada stok</div></div>
          <div class="card"><div class="stat-label">Modal Tertahan</div><div class="stat-value ${stuck > 0 ? 'text-amber' : ''}">${rupiah(stuck)}</div><div class="stat-sub">${totVal > 0 ? fmtPct(stuck / totVal) : '—'} dari persediaan · barang lambat &amp; tidak laku</div></div>
          <div class="card"><div class="stat-label">Rata-rata Stok Bertahan</div><div class="stat-value">${fmtDays(doiAll)}</div><div class="stat-sub">${doiAll ? `perputaran ± ${(365 / doiAll).toLocaleString('id-ID', { maximumFractionDigits: 1 })}× setahun` : 'belum ada penjualan'}</div></div>
          <div class="card"><div class="stat-label">Barang Kelas A</div><div class="stat-value">${fmtNum(A.length)} barang</div><div class="stat-sub">menyumbang ${fmtPct(aShare)} penjualan · jangan sampai habis</div></div>
        </div>
        <div class="card mt">
          <div class="toolbar" style="margin-bottom:8px"><h3 style="margin:0">Sebaran Nilai Persediaan</h3></div>
          ${totVal > 0 ? `<div class="hl-stack" role="img" aria-label="Sebaran nilai persediaan per status">${byStatus.filter((x) => x.val > 0).map((x) => `<span style="width:${(x.val / totVal) * 100}%;background:${HEALTH_ST[x.k][2]}" title="${HEALTH_ST[x.k][0]}: ${rupiah(x.val)} (${fmtPct(x.val / totVal)})"></span>`).join('')}</div>` : ''}
          <div class="hl-legend">${byStatus.filter((x) => x.k !== 'out').map((x) => `<button class="hl-leg ${v.st === x.k ? 'active' : ''}" data-st="${x.k}"><i style="background:${HEALTH_ST[x.k][2]}"></i><span><strong>${HEALTH_ST[x.k][0]}</strong> · ${fmtNum(x.n)} barang<br>${rupiah(x.val)}${totVal > 0 ? ` <small>(${fmtPct(x.val / totVal)})</small>` : ''}</span></button>`).join('')}
            <button class="hl-leg ${v.st === 'out' ? 'active' : ''}" data-st="out"><i style="background:${HEALTH_ST.out[2]}"></i><span><strong>Habis</strong> · ${fmtNum(byStatus.find((x) => x.k === 'out').n)} barang<br><small>${fmtNum(rows.filter((r) => r.st === 'out' && r.avg > 0).length)} masih dicari pembeli</small></span></button></div>
        </div>
        <div class="card mt">
          <div class="toolbar">
            <input type="search" id="hlQ" placeholder="Cari barang..." value="${esc(v.q)}">
            <select id="hlCat"><option value="">Semua kategori</option>${cats.map((c) => `<option ${c === v.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
            <select id="hlSt"><option value="">Semua status</option>${Object.entries(HEALTH_ST).map(([k, s]) => `<option value="${k}" ${k === v.st ? 'selected' : ''}>${s[0]}</option>`).join('')}</select>
            <select id="hlAbc"><option value="">Semua kelas</option>${['A', 'B', 'C'].map((k) => `<option ${k === v.abc ? 'selected' : ''}>${k}</option>`).join('')}</select>
            <span class="spacer"></span>
            <select id="hlSort">${[['value', 'Urut: Nilai stok terbesar'], ['doi', 'Urut: Stok paling lama habis'], ['revenue', 'Urut: Penjualan terbesar'], ['turn', 'Urut: Perputaran tercepat'], ['name', 'Urut: Nama']].map((o) => `<option value="${o[0]}" ${o[0] === v.sort ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Barang</th><th class="num">Stok</th><th class="num">Nilai Stok</th><th class="num">Terjual ${v.days} hr</th><th class="num">Stok Cukup</th><th class="num">Perputaran</th><th>Terakhir Terjual</th><th>Status</th><th></th></tr></thead>
            <tbody>${shown.length ? shown.map((r, i) => `<tr>
              <td style="white-space:normal;min-width:160px"><strong>${esc(r.p.name)}</strong> <span class="abc abc-${r.abc}" title="Kelas ${r.abc}: ${r.abc === 'A' ? 'penyumbang utama penjualan' : r.abc === 'B' ? 'penyumbang menengah' : 'penyumbang kecil'}">${r.abc}</span>
                <div class="muted" style="font-size:11px">${esc(r.p.sku)}${r.p.category ? ' · ' + esc(r.p.category) : ''}${r.revenue > 0 ? ' · ' + fmtPct(r.share) + ' penjualan' : ''}</div></td>
              <td class="num">${fmtNum(r.stock)} ${esc(r.p.unit)}</td>
              <td class="num">${rupiah(r.value)}</td>
              <td class="num">${r.sold > 0 ? fmtNum(r.sold) + ' ' + esc(r.p.unit) : '<span class="muted">0</span>'}${r.avg > 0 ? `<div class="muted" style="font-size:11px">${fmtNum(round2(r.avg))}/hari</div>` : ''}</td>
              <td class="num">${r.stock <= 0 ? '<span class="muted">—</span>' : r.doi === null ? '<span class="muted">tak terhingga</span>' : `<span class="${r.st === 'slow' ? 'text-amber' : r.st === 'fast' ? 'text-blue' : ''}">${fmtDays(r.doi)}</span>`}</td>
              <td class="num">${r.turn === null ? '<span class="muted">—</span>' : r.turn.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '×/thn'}</td>
              <td style="font-size:13px">${r.lastSale ? `${fmtDate(r.lastSale)}<div class="muted" style="font-size:11px">${fmtNum(daysBetween(r.lastSale, today()))} hari lalu</div>` : '<span class="muted">belum pernah</span>'}</td>
              <td><span class="badge ${HEALTH_ST[r.st][1]}">${HEALTH_ST[r.st][0]}</span></td>
              <td class="actions">${(r.st === 'slow' || r.st === 'dead') && canPage('promo') ? `<button class="btn btn-sm" data-promo="${i}" title="Buat promo agar stok cepat berputar">🏷 Promo</button>` : ''}${(r.st === 'out' || r.st === 'fast') && r.avg > 0 && canPage('pesanan') ? `<button class="btn btn-sm" data-order="${i}" title="Buat pesanan pembelian">📝 Pesan</button>` : ''}</td></tr>`).join('')
              : '<tr><td colspan="9" class="empty">Tidak ada barang yang cocok.</td></tr>'}</tbody>
          </table></div>
          ${list.length > LIMIT ? `<div class="mt"><button class="btn btn-sm" id="hlAll">${v.all ? 'Tampilkan ' + LIMIT + ' teratas' : 'Tampilkan semua (' + fmtNum(list.length) + ')'}</button></div>` : ''}
          <p class="muted" style="font-size:12px;margin-bottom:0"><strong>Stok cukup</strong> = stok sekarang ÷ rata-rata terjual per hari selama ${v.days} hari terakhir. <strong>Perputaran</strong> = berapa kali stok sebesar sekarang habis terjual dalam setahun (makin tinggi makin sehat). <strong>Segera habis</strong>: stok tinggal cukup ≤ 14 hari · <strong>Lambat</strong>: stok cukup &gt; ${fmtNum(state.settings.slowDays || 90)} hari · <strong>Tidak laku</strong>: tidak terjual sama sekali dalam ${v.days} hari. Kelas ABC dari pendapatan periode: A = barang yang bersama-sama menyumbang 80% penjualan.</p>
        </div>`;
    };
    draw();
    const set = (k, val) => { healthView[k] = val; healthView.all = false; draw(); };
    box.addEventListener('change', (e) => {
      const id = e.target.id;
      if (id === 'hlDays') set('days', +e.target.value);
      else if (id === 'hlWh') set('wh', e.target.value);
      else if (id === 'hlCat') set('cat', e.target.value);
      else if (id === 'hlSt') set('st', e.target.value);
      else if (id === 'hlAbc') set('abc', e.target.value);
      else if (id === 'hlSort') set('sort', e.target.value);
      else if (id === 'hlSlow') { const n = Math.round(num(e.target.value)); if (n >= 15 && n <= 730) { state.settings.slowDays = n; save(); draw(); } }
    });
    box.addEventListener('input', (e) => {
      if (e.target.id !== 'hlQ') return;
      healthView.q = e.target.value;
      clearTimeout(renderHealth._t);
      renderHealth._t = setTimeout(() => { draw(); const q = $('#hlQ', box); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250);
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.st) return set('st', v.st === b.dataset.st ? '' : b.dataset.st);
      if (b.id === 'hlAll') { healthView.all = !healthView.all; return draw(); }
      if (b.id === 'hlCsv') {
        const rows = healthView.rows || [];
        const csv = [['SKU', 'Barang', 'Kategori', 'Kelas ABC', 'Stok', 'Satuan', 'Nilai Stok', `Terjual ${v.days} hari`, 'Rata-rata/hari', 'Stok cukup (hari)', 'Perputaran per tahun', 'Pendapatan', ...(P ? ['Laba Kotor'] : []), 'Terakhir terjual', 'Terakhir dibeli', 'Status'],
          ...rows.map((r) => [r.p.sku, r.p.name, r.p.category || '', r.abc, r.stock, r.p.unit, r.value, r.sold, round2(r.avg), r.doi === null ? '' : Math.round(r.doi), r.turn === null ? '' : round2(r.turn), r.revenue, ...(P ? [r.profit] : []), r.lastSale, r.lastBuy, HEALTH_ST[r.st][0]])];
        return downloadFile('analisis-stok-' + today() + '.csv', toCSV(csv), 'text/csv');
      }
      const r = (healthView.rows || [])[b.dataset.promo ?? b.dataset.order];
      if (!r) return;
      if (b.dataset.promo !== undefined) return promoForm({ name: ('Cuci gudang ' + r.p.name).slice(0, 40), type: 'pct', value: r.st === 'dead' ? 20 : 10, scope: 'items', pids: [r.p.id], start: today(), end: addDays(today(), 30) });
      const cover = state.settings.planCover || 14;
      const need = Math.max(1, Math.ceil(round2(r.avg * cover + (r.p.minStock || 0) - r.stock - onOrder(r.p.id, v.wh))));
      orderForm({ supplier: supplierOf(r.p, lastBuys()), warehouseId: v.wh || defaultWh(), items: [{ productId: r.p.id, qty: need, unit: r.p.unit }] });
    });
  }

  // =========================================================
  // IMPOR BARANG (CSV / tempel dari Excel / Google Sheets)
  // =========================================================
  /** CSV/TSV sederhana dengan tanda kutip; pemisah dideteksi dari baris pertama (Tab, ; atau ,). */
  function parseTable(text) {
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const first = text.split('\n').find((l) => l.trim()) || '';
    const count = (ch) => first.split(ch).length - 1;
    const sep = count('\t') ? '\t' : count(';') > count(',') ? ';' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return { sep, rows: rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== '')) };
  }
  /** Angka gaya Indonesia atau internasional: "Rp 3.500", "3.500,50", "3500.5", "1,250". '' → null. */
  function parseAmount(v) {
    let t = String(v ?? '').replace(/rp\.?/i, '').replace(/[\s\u00a0]/g, '');
    if (!t) return null;
    const neg = /^-|^\(.*\)$/.test(t);
    t = t.replace(/[()\-]/g, '');
    const hasDot = t.includes('.'), hasComma = t.includes(',');
    if (hasDot && hasComma) {
      const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
      t = t.split(dec === '.' ? ',' : '.').join('').replace(dec, '.');
    } else if (hasComma) t = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    else if (hasDot) t = /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
    const n = Number(t);
    return isNaN(n) ? NaN : neg ? -n : n;
  }
  const IMPORT_COLS = {
    sku: ['sku', 'kode', 'kodebarang', 'kodebrg', 'code', 'kodeproduk'],
    barcode: ['barcode', 'ean', 'kodebarcode'],
    name: ['nama', 'namabarang', 'barang', 'name', 'produk', 'namaproduk', 'item'],
    category: ['kategori', 'category', 'jenis', 'golongan', 'kelompok'],
    unit: ['satuan', 'unit', 'uom'],
    buyPrice: ['hargabeli', 'modal', 'hargamodal', 'hpp', 'hargapokok', 'buyprice', 'cost'],
    sellPrice: ['hargajual', 'harga', 'hargaeceran', 'sellprice', 'price'],
    stock: ['stok', 'stokawal', 'stoktotal', 'qty', 'jumlah', 'stock'],
    minStock: ['stokminimum', 'minimum', 'minstok', 'stokmin', 'minstock', 'minimal'],
    tiers: ['hargagrosir', 'grosir', 'tiers'],
  };
  const LABELS = { sku: 'SKU', barcode: 'Barcode', name: 'Nama', category: 'Kategori', unit: 'Satuan', buyPrice: 'Harga Beli', sellPrice: 'Harga Jual', stock: 'Stok', minStock: 'Stok Minimum', tiers: 'Harga Grosir' };
  const normHead = (h) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
  function mapColumns(header) {
    const map = {}, whCols = {};
    header.forEach((h, i) => {
      const k = normHead(h);
      const w = warehouses().find((x) => k === 'stok' + normHead(x.name) || k === 'stok' + normHead(x.code || ''));
      if (w) { whCols[w.id] = i; return; }
      for (const f in IMPORT_COLS) if (map[f] === undefined && IMPORT_COLS[f].includes(k)) { map[f] = i; return; }
    });
    return { map, whCols };
  }
  /** Analisis baris impor: tiap baris → { status: new|update|skip|error, msg, data }. */
  function analyzeImport(rows, opts) {
    const { map, whCols } = mapColumns(rows[0]);
    const bySku = new Map(state.products.map((p) => [p.sku.toLowerCase(), p]));
    const byName = new Map(state.products.map((p) => [p.name.toLowerCase(), p]));
    const seenSku = new Set(), seenBarcode = new Map();
    let autoNo = state.products.length;
    const out = rows.slice(1).map((r, idx) => {
      const get = (f) => (map[f] === undefined ? '' : (r[map[f]] || '').trim());
      const res = { line: idx + 2, raw: r, warn: [] };
      const err = (m) => Object.assign(res, { status: 'error', msg: m });
      const sku = get('sku'), name = get('name');
      if (!sku && !name) return err('SKU dan nama kosong');
      const exist = (sku && bySku.get(sku.toLowerCase())) || (!sku && byName.get(name.toLowerCase())) || null;
      const key = (sku || name).toLowerCase();
      if (seenSku.has(key)) return err('Duplikat di file (baris sebelumnya sudah memakai ' + (sku ? 'SKU' : 'nama') + ' ini)');
      seenSku.add(key);
      const nums = {};
      for (const f of ['buyPrice', 'sellPrice', 'stock', 'minStock']) {
        const v = parseAmount(get(f));
        if (Number.isNaN(v)) return err(`${LABELS[f]} "${get(f)}" bukan angka`);
        if (v !== null && v < 0) return err(`${LABELS[f]} tidak boleh minus`);
        nums[f] = v;
      }
      const whStock = {};
      for (const wid in whCols) {
        const v = parseAmount(r[whCols[wid]] || '');
        if (Number.isNaN(v) || (v !== null && v < 0)) return err(`Stok ${whName(wid)} tidak valid`);
        if (v) whStock[wid] = v;
      }
      let tiers = null;
      if (get('tiers')) {
        tiers = [];
        for (const part of get('tiers').split(/[;|]/).map((x) => x.trim()).filter(Boolean)) {
          const m = part.match(/^(?:≥|>=)?\s*([\d.,]+)\s*[=:]\s*(?:rp\.?\s*)?([\d.,]+)$/i);
          if (!m) return err(`Format harga grosir "${part}" salah (contoh: 10=3300; 40=3100)`);
          tiers.push({ min: parseAmount(m[1]), price: parseAmount(m[2]) });
        }
        tiers.sort((a, b) => a.min - b.min);
      }
      const barcode = get('barcode');
      if (barcode) {
        const other = state.products.find((p) => p.barcode === barcode && p !== exist);
        if (other) return err(`Barcode dipakai barang lain (${other.name})`);
        if (seenBarcode.has(barcode)) return err(`Barcode sama dengan baris ${seenBarcode.get(barcode)}`);
        seenBarcode.set(barcode, res.line);
      }
      const sell = nums.sellPrice ?? (exist ? exist.sellPrice : 0);
      if (tiers) { const tp = tierProblem(tiers, sell); if (tp) return err(tp); }
      if (exist) {
        if (opts.existing === 'skip') return Object.assign(res, { status: 'skip', msg: 'Sudah ada (' + exist.sku + '), dilewati', product: exist });
        const data = {};
        if (name && name !== exist.name) data.name = name;
        if (barcode) data.barcode = barcode;
        if (get('category')) data.category = get('category');
        if (get('unit')) data.unit = get('unit');
        ['buyPrice', 'sellPrice', 'minStock'].forEach((f) => { if (nums[f] !== null && nums[f] !== exist[f]) data[f] = nums[f]; });
        if (data.category === exist.category) delete data.category;
        if (data.unit === exist.unit) delete data.unit;
        if (data.barcode === (exist.barcode || '')) delete data.barcode;
        if (tiers && JSON.stringify(tiers) !== JSON.stringify(tiersOf(exist))) data.tiers = tiers;
        if (nums.stock !== null || Object.keys(whStock).length) res.warn.push('stok diabaikan (pakai Stok Opname)');
        const changed = Object.keys(data);
        if (!changed.length) return Object.assign(res, { status: 'skip', msg: 'Tidak ada perubahan', product: exist });
        return Object.assign(res, { status: 'update', product: exist, data, msg: 'Ubah: ' + changed.map((f) => (LABELS[f] || f).toLowerCase()).join(', ') });
      }
      if (!name) return err('Nama barang wajib untuk barang baru');
      if (nums.sellPrice !== null && nums.buyPrice !== null && nums.sellPrice < nums.buyPrice) res.warn.push('harga jual di bawah modal');
      if (!nums.sellPrice) res.warn.push('harga jual 0');
      let newSku = sku;
      if (!newSku) { do { newSku = 'BRG-' + pad(++autoNo); } while (bySku.has(newSku.toLowerCase())); bySku.set(newSku.toLowerCase(), true); }
      const stocks = Object.keys(whStock).length ? whStock : nums.stock ? { [opts.warehouseId]: nums.stock } : {};
      return Object.assign(res, {
        status: 'new', msg: 'Barang baru' + (sku ? '' : ' (SKU otomatis ' + newSku + ')'),
        data: { sku: newSku, barcode, name, category: get('category'), unit: get('unit') || 'pcs', buyPrice: nums.buyPrice || 0, sellPrice: nums.sellPrice || 0,
          minStock: nums.minStock ?? 5, tiers: tiers || [] }, stocks,
      });
    });
    return { map, whCols, rows: out };
  }
  function commitImport(an) {
    let created = 0, updated = 0;
    an.rows.forEach((r) => {
      if (r.status === 'new') {
        const np = Object.assign({ id: uid(), stock: 0, stocks: {} }, r.data);
        state.products.push(np);
        Object.entries(r.stocks).forEach(([wh, q]) => { changeStock(np, wh, q); addMovement(np.id, 'in', q, today(), '', 'Stok awal (impor)', wh); });
        created++;
      } else if (r.status === 'update') { Object.assign(r.product, r.data); updated++; }
    });
    logAct(`Impor barang: ${created} baru, ${updated} diperbarui`);
    return { created, updated };
  }
  function importTemplate() {
    downloadFile('template-impor-barang.csv', '\uFEFF' + toCSV([
      ['SKU', 'Barcode', 'Nama', 'Kategori', 'Satuan', 'Harga Beli', 'Harga Jual', 'Stok', 'Stok Minimum', 'Harga Grosir'],
      ['BRG-0101', '8991234567890', 'Contoh Mie Goreng', 'Makanan', 'pcs', '2800', '3500', '100', '20', '10=3300; 40=3100'],
      ['', '', 'Contoh Gula 1kg (SKU otomatis)', 'Sembako', 'kg', '14.500', '17.000', '25', '5', ''],
    ]), 'text/csv');
  }

  function importModal() {
    openModal('Impor Data Barang', `
      <div class="import-src">
        <div>
          <p style="margin-top:0">1. Siapkan data di Excel / Google Sheets dengan baris pertama berisi judul kolom, misalnya
            <code>SKU, Nama, Kategori, Satuan, Harga Beli, Harga Jual, Stok, Stok Minimum, Barcode, Harga Grosir</code>.
            Urutan bebas; kolom yang tidak ada boleh dihilangkan. <a href="#" id="tplBtn">Unduh template</a></p>
          <p>2. <strong>Salin (Ctrl+C) tabelnya lalu tempel di sini</strong>, atau pilih file CSV.</p>
        </div>
        <textarea id="impText" rows="6" placeholder="Tempel data dari Excel / Google Sheets di sini (termasuk baris judul)…"></textarea>
        <div class="toolbar mt">
          <label class="btn" style="margin:0;color:var(--text)">📄 Pilih file CSV<input type="file" id="impFile" accept=".csv,.tsv,.txt,text/csv" hidden></label>
          <span class="muted" style="font-size:12px">File Excel (.xlsx): buka di Excel → <em>Simpan Sebagai → CSV</em>, atau cukup salin-tempel.</span>
        </div>
      </div>
      <div id="impOpts" class="form-grid mt" hidden>
        <div><label>Jika SKU sudah ada</label><select id="impExisting"><option value="update">Perbarui data (harga, nama, dll.)</option><option value="skip">Lewati</option></select></div>
        ${whSelect('impWh', defaultWh(), 'Stok awal barang baru masuk ke')}
      </div>
      <div id="impPreview" class="mt"></div>
      <div class="form-actions"><button class="btn" data-close>Batal</button><button class="btn btn-primary" id="impGo" disabled>⬆ Impor</button></div>`,
    (root) => {
      let parsed = null, an = null;
      const preview = () => {
        const box = $('#impPreview', root);
        $('#impGo', root).disabled = true;
        if (!parsed || parsed.rows.length < 2) { $('#impOpts', root).hidden = true; box.innerHTML = parsed ? '<div class="empty">Butuh baris judul dan minimal satu baris data.</div>' : ''; return; }
        an = analyzeImport(parsed.rows, { existing: $('#impExisting', root).value, warehouseId: ($('[name=impWh]', root) || {}).value || defaultWh() });
        $('#impOpts', root).hidden = false;
        const found = Object.keys(an.map);
        if (an.map.name === undefined && an.map.sku === undefined) { box.innerHTML = `<div class="empty">Kolom <strong>Nama</strong> atau <strong>SKU</strong> tidak ditemukan di baris judul.<br><span class="muted">Judul terbaca: ${esc(parsed.rows[0].join(' | '))}</span></div>`; return; }
        const c = (st) => an.rows.filter((r) => r.status === st).length;
        const unknown = parsed.rows[0].filter((h, i) => h && !Object.values(an.map).includes(i) && !Object.values(an.whCols).includes(i));
        const badge = { new: ['Baru', 'badge-green'], update: ['Perbarui', 'badge-blue'], skip: ['Lewati', 'badge-gray'], error: ['Error', 'badge-red'] };
        box.innerHTML = `
          <div class="import-sum">
            <span class="badge badge-green">${c('new')} baru</span><span class="badge badge-blue">${c('update')} diperbarui</span>
            <span class="badge badge-gray">${c('skip')} dilewati</span><span class="badge badge-red">${c('error')} error</span>
            <span class="muted" style="font-size:12px">Kolom dikenali: ${found.map((f) => LABELS[f]).concat(Object.keys(an.whCols).map((w) => 'Stok ' + whName(w))).join(', ')}${unknown.length ? ` · diabaikan: ${esc(unknown.join(', '))}` : ''}</span>
          </div>
          <div class="table-wrap" style="max-height:42vh;overflow:auto"><table>
            <thead><tr><th>Baris</th><th>Status</th><th>SKU</th><th>Nama</th><th class="num">Harga Beli</th><th class="num">Harga Jual</th><th class="num">Stok</th><th>Keterangan</th></tr></thead>
            <tbody>${an.rows.slice(0, 300).map((r) => {
              const d = r.data || {}, p = r.product || {};
              const st = r.stocks ? Object.values(r.stocks).reduce((a, b) => a + b, 0) : null;
              return `<tr class="${r.status === 'error' ? 'row-err' : ''}"><td>${r.line}</td><td><span class="badge ${badge[r.status][1]}">${badge[r.status][0]}</span></td>
                <td>${esc(d.sku || p.sku || (an.map.sku !== undefined ? r.raw[an.map.sku] || '' : ''))}</td><td>${esc(d.name || p.name || (r.raw[an.map.name] || ''))}</td>
                <td class="num">${d.buyPrice !== undefined ? rupiah(d.buyPrice) : ''}</td><td class="num">${d.sellPrice !== undefined ? rupiah(d.sellPrice) : ''}</td>
                <td class="num">${st ? fmtNum(st) : ''}</td>
                <td style="white-space:normal;font-size:12px">${esc(r.msg || '')}${r.warn.length ? ` <span class="text-red">· ${esc(r.warn.join(' · '))}</span>` : ''}</td></tr>`;
            }).join('')}</tbody>
          </table></div>
          ${an.rows.length > 300 ? `<div class="muted" style="font-size:12px">Menampilkan 300 dari ${an.rows.length} baris.</div>` : ''}
          ${c('error') ? '<div class="muted" style="font-size:12px;margin-top:6px">Baris error tidak ikut diimpor. Perbaiki di Excel lalu tempel ulang, atau lanjutkan tanpa baris tersebut.</div>' : ''}`;
        const n = c('new') + c('update');
        $('#impGo', root).disabled = !n;
        $('#impGo', root).textContent = n ? `⬆ Impor ${n} barang` : '⬆ Impor';
      };
      const load = (text) => { parsed = text.trim() ? parseTable(text) : null; preview(); };
      $('#tplBtn', root).onclick = (e) => { e.preventDefault(); importTemplate(); };
      $('#impText', root).addEventListener('input', (e) => load(e.target.value));
      $('#impFile', root).onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => { $('#impText', root).value = rd.result; load(rd.result); };
        rd.readAsText(f);
      };
      $('#impExisting', root).onchange = preview;
      if ($('[name=impWh]', root)) $('[name=impWh]', root).onchange = preview;
      $('#impGo', root).onclick = () => {
        if (!an) return;
        const errs = an.rows.filter((r) => r.status === 'error').length;
        if (errs && !confirm(`${errs} baris error akan dilewati. Lanjutkan impor?`)) return;
        const res = commitImport(an);
        save(); closeModal(); render();
        toast(`Impor selesai: ${res.created} barang baru, ${res.updated} diperbarui`);
      };
      $('#impText', root).focus();
    }, true);
  }

  function productForm(p) {
    const isNew = !p;
    p = p || { sku: 'BRG-' + pad(state.products.length + 1), name: '', category: '', unit: 'pcs', buyPrice: 0, sellPrice: 0, stock: 0, minStock: 5 };
    const cats = [...new Set(state.products.map((x) => x.category).filter(Boolean))];
    openModal(isNew ? 'Tambah Barang' : 'Edit Barang', `
      <form id="f" class="form-grid">
        <div><label>SKU / Kode</label><input name="sku" value="${esc(p.sku)}" required></div>
        <div><label>Satuan</label><input name="unit" value="${esc(p.unit)}" placeholder="pcs, kg, box..." required></div>
        <div class="full"><label>Nama Barang</label><input name="name" value="${esc(p.name)}" required></div>
        <div class="full"><label>Barcode (opsional — untuk scanner di kasir)</label><input name="barcode" value="${esc(p.barcode || '')}" placeholder="scan atau ketik kode barcode kemasan"></div>
        <div class="full"><label>Kategori</label><input name="category" value="${esc(p.category)}" list="catList"><datalist id="catList">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div><label>Harga Beli (modal)</label><input name="buyPrice" type="number" min="0" step="any" value="${p.buyPrice}"></div>
        <div><label>Harga Jual (eceran)</label><input name="sellPrice" type="number" min="0" step="any" value="${p.sellPrice}"></div>
        <div class="full tier-box">
          <div class="toolbar" style="margin-bottom:6px"><strong>Satuan Lain</strong><span class="muted" style="font-size:12px">mis. dus isi 40 — stok tetap dihitung dalam satuan dasar</span><span class="spacer"></span><button type="button" class="btn btn-sm" id="addUnit">+ Satuan</button></div>
          <div id="unitRows"></div>
        </div>
        <div class="full tier-box">
          <div class="toolbar" style="margin-bottom:6px"><strong>Harga Grosir</strong><span class="muted" style="font-size:12px">harga otomatis turun saat jumlah beli mencapai batas</span><span class="spacer"></span><button type="button" class="btn btn-sm" id="addTier">+ Tingkat</button></div>
          <div id="tiers"></div>
          <div class="muted" style="font-size:12px" id="tierHint"></div>
        </div>
        ${isNew ? `<div><label>Stok Awal</label><input name="stock" type="number" min="0" step="any" value="0"></div>${whSelect('warehouseId', defaultWh(), 'Gudang stok awal')}` : ''}
        <div><label>Stok Minimum (peringatan)</label><input name="minStock" type="number" min="0" step="any" value="${p.minStock}"></div>
        <div class="full"><label class="check"><input type="checkbox" name="trackExp" ${p.trackExp ? 'checked' : ''}> Lacak tanggal kedaluwarsa (ED) — isi ED tiap pembelian, muncul peringatan sebelum kedaluwarsa</label></div>
        ${isNew ? '<div class="exp-init" hidden><label>ED stok awal (opsional)</label><input name="expInit" type="date"></div>' : ''}
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      const te = $('[name=trackExp]', root), ei = $('.exp-init', root);
      if (ei) { const sync = () => (ei.hidden = !te.checked); te.onchange = sync; sync(); }
      const box = $('#tiers', root);
      const addTier = (min = '', price = '') => {
        const row = document.createElement('div');
        row.className = 'tier-row';
        row.innerHTML = `<label>Beli ≥</label><input class="tmin" type="number" min="2" step="any" value="${min}" placeholder="mis. 10">
          <label>${esc(p.unit || 'pcs')}, harga</label><input class="tprice" type="number" min="1" step="any" value="${price}" placeholder="Rp per ${esc(p.unit || 'pcs')}">
          <span class="tsave muted"></span><button type="button" class="icon-btn trm" title="Hapus">✕</button>`;
        box.appendChild(row);
      };
      const readTiers = () => $$('.tier-row', box).map((r) => ({ min: num($('.tmin', r).value), price: num($('.tprice', r).value) }))
        .filter((t) => t.min || t.price).sort((a, b) => a.min - b.min);
      const hint = () => {
        const sell = num($('[name=sellPrice]', root).value), buy = num($('[name=buyPrice]', root).value);
        $$('.tier-row', box).forEach((r) => {
          const pr = num($('.tprice', r).value);
          $('.tsave', r).innerHTML = pr && sell ? (pr < buy ? '<span class="text-red">di bawah modal</span>' : `hemat ${Math.round((1 - pr / sell) * 100)}%`) : '';
        });
        const t = readTiers();
        $('#tierHint', root).textContent = t.length ? 'Contoh: beli ' + fmtNum(t[t.length - 1].min) + ' → ' + rupiah(t[t.length - 1].price * t[t.length - 1].min) + ' (eceran ' + rupiah(sell * t[t.length - 1].min) + ')' : 'Kosongkan jika tidak ada harga grosir.';
      };
      tiersOf(p).forEach((t) => addTier(t.min, t.price));
      const ubox = $('#unitRows', root);
      const baseUnit = () => $('[name=unit]', root).value.trim() || 'pcs';
      const addUnit = (u = {}) => {
        const row = document.createElement('div');
        row.className = 'tier-row';
        row.innerHTML = `<label>1</label><input class="uname" value="${esc(u.name || '')}" placeholder="dus" style="width:80px">
          <label>isi</label><input class="ufac" type="number" min="2" step="any" value="${u.factor || ''}" placeholder="40" style="width:80px"><label class="ubase">${esc(baseUnit())}</label>
          <label>harga</label><input class="uprice" type="number" min="0" step="any" value="${u.price || ''}" placeholder="otomatis">
          <input class="ubar" value="${esc(u.barcode || '')}" placeholder="barcode (opsional)" style="width:150px">
          <span class="usave muted"></span><button type="button" class="icon-btn urm" title="Hapus">✕</button>`;
        ubox.appendChild(row);
      };
      const readUnits = () => $$('.tier-row', ubox).map((r) => ({ name: $('.uname', r).value.trim(), factor: num($('.ufac', r).value), price: num($('.uprice', r).value), barcode: $('.ubar', r).value.trim() }))
        .filter((u) => u.name || u.factor || u.price || u.barcode);
      const uhint = () => {
        const sell = num($('[name=sellPrice]', root).value), buy = num($('[name=buyPrice]', root).value);
        $$('.ubase', ubox).forEach((l) => (l.textContent = baseUnit()));
        $$('.tier-row', ubox).forEach((r) => {
          const f = num($('.ufac', r).value), pr = num($('.uprice', r).value);
          $('.uprice', r).placeholder = f > 1 && sell ? String(round2(sell * f)) : 'otomatis';
          const eff = pr || sell * f;
          $('.usave', r).innerHTML = f > 1 && eff ? (eff < buy * f ? '<span class="text-red">di bawah modal</span>' : sell && pr && pr < sell * f ? `${rupiah(pr / f)}/${esc(baseUnit())}` : '') : '';
        });
      };
      unitsOf(p).forEach((u) => addUnit(u));
      $('#addUnit', root).onclick = () => { addUnit(); uhint(); $$('.uname', ubox).pop().focus(); };
      ubox.addEventListener('click', (e) => { if (e.target.closest('.urm')) { e.target.closest('.tier-row').remove(); uhint(); } });
      $('#f', root).addEventListener('input', uhint);
      uhint();
      $('#addTier', root).onclick = () => { addTier(); hint(); $$('.tmin', box).pop().focus(); };
      box.addEventListener('click', (e) => { if (e.target.closest('.trm')) { e.target.closest('.tier-row').remove(); hint(); } });
      $('#f', root).addEventListener('input', hint);
      hint();
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const sku = fd.sku.trim();
        if (state.products.some((x) => x.sku.toLowerCase() === sku.toLowerCase() && x.id !== p.id)) return toast('SKU sudah dipakai barang lain.', 'error');
        const barcode = (fd.barcode || '').trim();
        if (barcode && state.products.some((x) => (x.barcode === barcode && x.id !== p.id) || unitsOf(x).some((u) => u.barcode === barcode))) return toast('Barcode sudah dipakai barang lain.', 'error');
        const data = { sku, barcode, name: fd.name.trim(), category: fd.category.trim(), unit: fd.unit.trim(), buyPrice: num(fd.buyPrice), sellPrice: num(fd.sellPrice), minStock: num(fd.minStock), trackExp: !!fd.trackExp };
        const tiers = readTiers();
        const bad = tierProblem(tiers, data.sellPrice);
        if (bad) return toast(bad, 'error');
        const below = tiers.find((t) => t.price < data.buyPrice);
        if (below && !confirm(`Harga grosir ${rupiah(below.price)} (≥${fmtNum(below.min)}) di bawah harga modal ${rupiah(data.buyPrice)}. Tetap simpan?`)) return;
        data.tiers = tiers;
        const units = readUnits();
        const names = new Set([data.unit.toLowerCase()]);
        for (const u of units) {
          if (!u.name) return toast('Isi nama satuan lain (mis. dus).', 'error');
          if (names.has(u.name.toLowerCase())) return toast(`Nama satuan "${u.name}" dobel atau sama dengan satuan dasar.`, 'error');
          names.add(u.name.toLowerCase());
          if (!(u.factor > 1)) return toast(`Isi satuan "${u.name}" harus lebih dari 1 ${data.unit}.`, 'error');
          if (u.barcode && (u.barcode === barcode || state.products.some((x) => x.id !== p.id && (x.barcode === u.barcode || unitsOf(x).some((y) => y.barcode === u.barcode))) || units.filter((y) => y.barcode === u.barcode).length > 1))
            return toast(`Barcode ${u.barcode} sudah dipakai.`, 'error');
          if (!u.price) delete u.price;
          if (!u.barcode) delete u.barcode;
        }
        if (!isNew && unitsOf(p).some((u) => !units.find((x) => x.name === u.name)) && held.some((h) => h.cart.items.some((i) => i.productId === p.id && i.unit && i.unit !== data.unit)))
          return toast('Satuan yang dihapus masih dipakai transaksi kasir yang ditahan.', 'error');
        data.units = units;
        if (isNew) {
          const np = Object.assign({ id: uid(), stock: 0, stocks: {} }, data);
          const wh = fd.warehouseId || defaultWh();
          changeStock(np, wh, num(fd.stock));
          state.products.push(np);
          if (np.stock > 0) addMovement(np.id, 'in', np.stock, today(), '', 'Stok awal', wh);
          if (np.stock > 0 && np.trackExp && fd.expInit) state.batches.push({ id: uid(), productId: np.id, warehouseId: wh, exp: fd.expInit, qty: np.stock, date: today(), ref: '', src: 'manual' });
        } else {
          Object.assign(p, data);
        }
        save(); closeModal(); render(); toast('Barang disimpan');
      };
    });
  }

  function adjustForm(p, wh) {
    wh = wh || defaultWh();
    openModal('Sesuaikan Stok: ' + p.name, `
      <form id="f" class="form-grid">
        ${whSelect('warehouseId', wh, 'Gudang')}
        <div class="full muted">Stok ${multiWh() ? 'di gudang ini' : 'saat ini'}: <strong id="curStock">${fmtNum(stockAt(p, wh))} ${esc(p.unit)}</strong>. Gunakan untuk stok opname, barang rusak/hilang, atau koreksi.</div>
        <div><label>Jenis</label><select name="type">
          <option value="in">Tambah stok (+)</option><option value="out">Kurangi stok (−)</option><option value="set">Set stok fisik (opname)</option></select></div>
        <div><label>Jumlah</label><input name="qty" type="number" min="0" step="any" required></div>
        <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
        <div><label>Keterangan</label><input name="note" placeholder="mis. Barang rusak"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      const whIn = $('[name=warehouseId]', root);
      if (whIn) whIn.onchange = () => ($('#curStock', root).textContent = fmtNum(stockAt(p, whIn.value)) + ' ' + p.unit);
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const w = fd.warehouseId || wh;
        const cur = stockAt(p, w);
        let qty = num(fd.qty);
        let type = fd.type;
        if (type === 'set') {
          const diff = qty - cur;
          if (diff === 0) { closeModal(); return; }
          type = diff > 0 ? 'in' : 'out';
          qty = Math.abs(diff);
          fd.note = fd.note || 'Stok opname';
        }
        if (type === 'out' && qty > cur) return toast('Jumlah melebihi stok yang ada.', 'error');
        changeStock(p, w, type === 'in' ? qty : -qty);
        addMovement(p.id, type === 'in' ? 'adj-in' : 'adj-out', qty, fd.date, '', fd.note || 'Penyesuaian', w, { value: round2(qty * p.buyPrice) });
        save(); closeModal(); render(); toast('Stok diperbarui');
      };
    });
  }

  // =========================================================
  // STOK OPNAME
  // =========================================================
  // Sesi opname memotret stok sistem saat dibuat (system). Saat diselesaikan, selisih (fisik − sistem)
  // ditambahkan ke stok terkini, sehingga transaksi yang terjadi selama penghitungan tetap terhitung.
  const opCounted = (o) => o.items.filter((i) => i.counted !== '' && i.counted != null);
  const opDiff = (i) => round2(num(i.counted) - i.system);
  const opCost = (i) => (i.done ? i.cost : (product(i.productId) || {}).buyPrice || 0);
  function opSummary(o) {
    const c = opCounted(o);
    const diffs = c.filter((i) => opDiff(i) !== 0);
    const plus = diffs.filter((i) => opDiff(i) > 0).reduce((a, i) => a + opDiff(i) * opCost(i), 0);
    const minus = diffs.filter((i) => opDiff(i) < 0).reduce((a, i) => a - opDiff(i) * opCost(i), 0);
    return { counted: c.length, total: o.items.length, diffCount: diffs.length, plus: round2(plus), minus: round2(minus), net: round2(plus - minus) };
  }

  function renderOpnames(el) {
    el.innerHTML = `
      <div class="toolbar"><span class="muted">Hitung fisik barang di gudang, catat hasilnya, lalu sistem menyesuaikan stok dan mencatat selisihnya.</span><span class="spacer"></span>
        <button class="btn btn-primary" id="addBtn">+ Opname Baru</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>No.</th><th>Tanggal</th>${multiWh() ? '<th>Gudang</th>' : ''}<th>Cakupan</th><th>Status</th><th class="num">Dihitung</th><th class="num">Selisih</th><th class="num">Nilai Selisih</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const list = state.opnames.slice().sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
    $('#rows').innerHTML = list.length ? list.map((o) => {
      const sm = opSummary(o);
      return `<tr><td><strong>${esc(o.no)}</strong></td><td>${fmtDate(o.date)}</td>${multiWh() ? `<td>${esc(whName(o.warehouseId))}</td>` : ''}
        <td>${esc(o.category || 'Semua barang')}${o.note ? `<div class="muted" style="font-size:12px">${esc(o.note)}</div>` : ''}</td>
        <td>${o.status === 'done' ? '<span class="badge badge-green">Selesai</span>' : '<span class="badge badge-yellow">Draft</span>'}</td>
        <td class="num">${sm.counted} / ${sm.total}</td><td class="num">${sm.diffCount ? sm.diffCount + ' barang' : '-'}</td>
        <td class="num ${sm.net < 0 ? 'text-red' : sm.net > 0 ? 'text-green' : ''}">${sm.diffCount ? rupiah(sm.net) : '-'}</td>
        <td class="actions">${o.status === 'done' ? `<button class="btn btn-sm" data-view="${o.id}">Lihat</button>` : `<button class="btn btn-sm btn-primary" data-edit="${o.id}">Lanjutkan</button>`}
          <button class="btn btn-sm" data-sheet="${o.id}" title="Cetak lembar hitung untuk petugas">🖨</button><button class="btn btn-sm" data-del="${o.id}">${o.status === 'done' ? 'Batalkan' : 'Hapus'}</button></td></tr>`;
    }).join('') : `<tr><td colspan="${multiWh() ? 9 : 8}" class="empty">Belum ada stok opname. Klik "+ Opname Baru" untuk mulai menghitung.</td></tr>`;
    $('#addBtn').onclick = () => {
      if (!state.products.length) return toast('Tambahkan data barang terlebih dahulu.', 'error');
      opnameNewForm();
    };
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const o = state.opnames.find((x) => x.id === (b.dataset.view || b.dataset.edit || b.dataset.sheet || b.dataset.del));
      if (b.dataset.view) viewOpname(o);
      if (b.dataset.edit) opnameCount(o);
      if (b.dataset.sheet) printOpnameSheet(o);
      if (b.dataset.del) deleteOpname(o);
    };
  }

  function opnameNewForm() {
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    openModal('Opname Baru', `
      <form id="of" class="form-grid">
        ${whSelect('warehouseId', defaultWh(), 'Gudang yang dihitung')}
        <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
        <div><label>Barang yang dihitung</label><select name="category"><option value="">Semua barang</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
        <div class="${multiWh() ? '' : 'full'}"><label>Catatan</label><input name="note" placeholder="mis. Opname akhir bulan"></div>
        <div class="full muted" style="font-size:13px">Stok sistem dicatat saat sesi dibuat. Anda bisa menghitung bertahap (simpan draft) dan tetap berjualan; penjualan selama penghitungan tetap diperhitungkan saat opname diselesaikan.</div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Mulai Hitung</button></div>
      </form>`, (root) => {
      $('#of', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const wh = fd.warehouseId || defaultWh();
        if (state.opnames.some((o) => o.status === 'draft' && o.warehouseId === wh) && !confirm(`Masih ada opname draft untuk ${whName(wh)}. Tetap buat sesi baru?`)) return;
        const prods = state.products.filter((p) => !fd.category || p.category === fd.category).sort((a, b) => a.name.localeCompare(b.name));
        if (!prods.length) return toast('Tidak ada barang pada kategori ini.', 'error');
        state.counters.opname = (state.counters.opname || 0) + 1;
        const o = {
          id: uid(), no: 'SO-' + fd.date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.opname), date: fd.date, warehouseId: wh,
          category: fd.category || '', note: fd.note.trim(), status: 'draft', by: who(),
          items: prods.map((p) => ({ productId: p.id, name: p.name, sku: p.sku, unit: p.unit, system: stockAt(p, wh), counted: '' })),
        };
        state.opnames.push(o);
        save(); render();
        opnameCount(o);
      };
    });
  }

  /** Layar penghitungan: isi stok fisik, scan barcode (+1 per scan), simpan draft atau selesaikan. */
  function opnameCount(o) {
    openModal(`Hitung Stok — ${o.no}${multiWh() ? ' · ' + esc(whName(o.warehouseId)) : ''}`, `
      <div class="toolbar">
        <input type="search" id="oq" placeholder="Cari barang…" style="min-width:200px">
        <input id="oscan" placeholder="📷 Scan barcode / SKU (+1)" style="min-width:220px" autocomplete="off">
        <select id="of2"><option value="">Semua</option><option value="todo">Belum dihitung</option><option value="diff">Ada selisih</option></select>
        <label style="margin:0;display:flex;gap:6px;align-items:center;color:var(--text)"><input type="checkbox" id="oblind" style="width:auto">Sembunyikan stok sistem</label>
      </div>
      <div class="table-wrap" style="max-height:52vh;overflow:auto"><table class="items-table">
        <thead><tr><th>Barang</th><th class="num osys">Sistem</th><th class="num">Fisik</th><th class="num osys">Selisih</th><th class="num osys">Nilai</th></tr></thead>
        <tbody id="orows"></tbody>
      </table></div>
      <div class="toolbar mt"><button type="button" class="btn btn-sm" id="ofill">Isi yang kosong = stok sistem</button><span class="spacer"></span><span id="osum" class="muted"></span></div>
      <div class="form-actions"><button class="btn" id="osave">💾 Simpan Draft</button><button class="btn btn-primary" id="odone">✔ Selesaikan Opname</button></div>`,
    (root) => {
      const tbody = $('#orows', root);
      const byId = new Map(o.items.map((i) => [i.productId, i]));
      tbody.innerHTML = o.items.map((i) => `<tr data-pid="${i.productId}"><td><strong>${esc(i.name)}</strong><div class="muted" style="font-size:11px">${esc(i.sku || '')}</div></td>
        <td class="num osys">${fmtNum(i.system)} ${esc(i.unit)}</td>
        <td class="num"><input class="ocnt" type="number" min="0" step="any" value="${esc(i.counted)}" style="width:90px"></td>
        <td class="num osys odiff">-</td><td class="num osys oval">-</td></tr>`).join('');
      const updRow = (tr) => {
        const i = byId.get(tr.dataset.pid);
        i.counted = $('.ocnt', tr).value === '' ? '' : round2(num($('.ocnt', tr).value));
        const has = i.counted !== '';
        const d = has ? opDiff(i) : 0;
        $('.odiff', tr).textContent = has ? (d > 0 ? '+' : '') + fmtNum(d) : '-';
        $('.oval', tr).textContent = has && d ? rupiah(d * opCost(i)) : '-';
        $('.odiff', tr).className = 'num osys odiff ' + (d < 0 ? 'text-red' : d > 0 ? 'text-green' : '');
        tr.dataset.state = !has ? 'todo' : d ? 'diff' : 'ok';
      };
      const updSum = () => {
        const sm = opSummary(o);
        $('#osum', root).innerHTML = `Dihitung <strong>${sm.counted}/${sm.total}</strong> · selisih ${sm.diffCount} barang · <span class="${sm.net < 0 ? 'text-red' : 'text-green'}">${rupiah(sm.net)}</span>`;
      };
      const filter = () => {
        const q = $('#oq', root).value.toLowerCase(), f = $('#of2', root).value;
        $$('tr', tbody).forEach((tr) => {
          const i = byId.get(tr.dataset.pid);
          tr.hidden = !((!q || (i.name + ' ' + (i.sku || '')).toLowerCase().includes(q)) && (!f || tr.dataset.state === f));
        });
      };
      $$('tr', tbody).forEach(updRow); updSum();
      tbody.addEventListener('input', (e) => { updRow(e.target.closest('tr')); updSum(); });
      tbody.addEventListener('change', filter);
      $('#oq', root).addEventListener('input', filter);
      $('#of2', root).addEventListener('input', filter);
      $('#oblind', root).onchange = (e) => $$('.osys', root).forEach((c) => (c.style.visibility = e.target.checked ? 'hidden' : ''));
      $('#oscan', root).addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const hit = findCode(e.target.value);
        const p = hit && hit.p;
        e.target.value = '';
        const tr = p && $(`tr[data-pid="${p.id}"]`, tbody);
        if (!tr) return toast(p ? `"${p.name}" tidak termasuk sesi opname ini.` : 'Kode tidak ditemukan.', 'error');
        const inp = $('.ocnt', tr);
        inp.value = round2(num(inp.value) + hit.u.factor);
        if (hit.u.factor > 1) toast(`+1 ${hit.u.name} = ${fmtNum(hit.u.factor)} ${p.unit}`);
        updRow(tr); updSum();
        tr.hidden = false; tr.scrollIntoView({ block: 'nearest' });
        tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash');
      });
      $('#ofill', root).onclick = () => {
        $$('tr', tbody).forEach((tr) => { const inp = $('.ocnt', tr); if (inp.value === '') { inp.value = byId.get(tr.dataset.pid).system; updRow(tr); } });
        updSum(); filter();
      };
      $('#osave', root).onclick = () => { save(); render(); closeModal(); toast('Draft ' + o.no + ' tersimpan'); };
      $('#odone', root).onclick = () => {
        const sm = opSummary(o);
        if (!sm.counted) return toast('Belum ada barang yang dihitung.', 'error');
        if (finishOpname(o, sm)) { closeModal(); render(); viewOpname(o); }
      };
      setTimeout(() => $('#oscan', root)?.focus(), 50);
    }, true);
  }

  function finishOpname(o, sm) {
    const wh = o.warehouseId;
    const todo = sm.total - sm.counted;
    for (const i of opCounted(o)) {
      const p = product(i.productId);
      if (p && stockAt(p, wh) + opDiff(i) < 0) return toast(`Stok "${p.name}" akan menjadi minus (stok saat ini ${fmtNum(stockAt(p, wh))}). Periksa kembali hasil hitung.`, 'error'), false;
    }
    if (!confirm(`Selesaikan ${o.no}?\n\n• ${sm.counted} barang dihitung${todo ? `, ${todo} belum dihitung (tidak diubah)` : ''}\n• ${sm.diffCount} barang selisih\n• Lebih ${rupiah(sm.plus)} · Kurang ${rupiah(sm.minus)} · Bersih ${rupiah(sm.net)}\n\nStok akan disesuaikan dan selisih dicatat di laporan laba rugi.`)) return false;
    applyOpname(o);
    save();
    toast(o.no + ' selesai, stok disesuaikan');
    return true;
  }
  function applyOpname(o) {
    const wh = o.warehouseId;
    opCounted(o).forEach((i) => {
      const p = product(i.productId);
      i.cost = p ? p.buyPrice : 0;
      i.done = true;
      const d = opDiff(i);
      if (!p || !d) return;
      changeStock(p, wh, d);
      addMovement(p.id, d > 0 ? 'adj-in' : 'adj-out', Math.abs(d), o.date, o.no, 'Stok opname: fisik ' + fmtNum(i.counted) + ', sistem ' + fmtNum(i.system), wh, { value: round2(Math.abs(d) * i.cost) });
    });
    o.status = 'done';
    o.doneAt = today();
    o.doneBy = who();
  }

  function deleteOpname(o) {
    if (o.status !== 'done') {
      if (!allowDel(`Hapus draft ${o.no}? Hasil hitung yang sudah diisi akan hilang.`)) return;
    } else {
      for (const i of opCounted(o)) {
        const p = product(i.productId);
        if (p && opDiff(i) > 0 && stockAt(p, o.warehouseId) < opDiff(i)) return toast(`Tidak bisa dibatalkan: stok "${p.name}" sudah terpakai.`, 'error');
      }
      if (!allowDel(`Batalkan ${o.no}? Penyesuaian stok dari opname ini dikembalikan.`)) return;
      opCounted(o).forEach((i) => { const p = product(i.productId); if (p && opDiff(i)) changeStock(p, o.warehouseId, -opDiff(i)); });
      state.movements = state.movements.filter((m) => m.ref !== o.no);
    }
    state.opnames = state.opnames.filter((x) => x.id !== o.id);
    save(); render(); toast(o.no + (o.status === 'done' ? ' dibatalkan' : ' dihapus'));
  }

  const opHeader = (title, o) => {
    const s = state.settings;
    return `<div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center">
      <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
        <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}</span></div></div>
      <div style="text-align:right"><strong>${title}</strong><br>${esc(o.no)}<br>${fmtDate(o.date)}</div>
    </div>
    <p>Gudang: <strong>${esc(whName(o.warehouseId))}</strong> · Cakupan: ${esc(o.category || 'Semua barang')}${o.note ? ' · ' + esc(o.note) : ''}</p>`;
  };
  const opSigns = (labels) => `<div class="sign-row" style="grid-template-columns:repeat(${labels.length},1fr)">${labels.map((l) => `<div><div>${l}</div><div style="height:56px"></div><div>(____________________)</div></div>`).join('')}</div>`;

  /** Lembar hitung kosong untuk petugas gudang (blind count: stok sistem tidak ditampilkan). */
  function printOpnameSheet(o) {
    openModal('Cetak Lembar Hitung ' + o.no, `
      <p>Lembar ini dibawa petugas ke gudang untuk mencatat jumlah fisik (${o.items.length} barang). Hasilnya lalu diinput di layar <em>Lanjutkan</em>.</p>
      <p class="muted" style="font-size:13px">Disarankan <strong>tanpa stok sistem</strong> agar petugas menghitung apa adanya, tidak terpengaruh angka di komputer.</p>
      <div class="form-actions"><button class="btn" id="shWith">Dengan stok sistem</button><button class="btn btn-primary" id="shBlind">🖨 Tanpa stok sistem</button></div>`, (root) => {
      $('#shWith', root).onclick = () => { closeModal(); doPrintSheet(o, false); };
      $('#shBlind', root).onclick = () => { closeModal(); doPrintSheet(o, true); };
    });
  }
  function doPrintSheet(o, blind) {
    printHTML(`<div class="print-area">${opHeader('LEMBAR HITUNG STOK OPNAME', o)}
      <table class="op-sheet"><thead><tr><th>No</th><th>SKU</th><th>Barang</th><th>Satuan</th>${blind ? '' : '<th class="num">Sistem</th>'}<th style="width:110px">Fisik</th><th style="width:160px">Keterangan</th></tr></thead>
      <tbody>${o.items.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.sku || '')}</td><td>${esc(i.name)}</td><td>${esc(i.unit)}</td>${blind ? '' : `<td class="num">${fmtNum(i.system)}</td>`}<td></td><td></td></tr>`).join('')}</tbody></table>
      ${opSigns(['Petugas hitung', 'Pemeriksa'])}</div>`);
  }

  /** Berita acara hasil opname. */
  function viewOpname(o) {
    const sm = opSummary(o);
    const rows = opCounted(o);
    const html = `<div class="print-area">${opHeader('BERITA ACARA STOK OPNAME', o)}
      <div class="table-wrap"><table>
        <thead><tr><th>Barang</th><th class="num">Sistem</th><th class="num">Fisik</th><th class="num">Selisih</th><th class="num">Harga Pokok</th><th class="num">Nilai Selisih</th></tr></thead>
        <tbody>${rows.map((i) => { const d = opDiff(i); return `<tr><td>${esc(i.name)}</td><td class="num">${fmtNum(i.system)} ${esc(i.unit)}</td><td class="num">${fmtNum(i.counted)}</td>
          <td class="num ${d < 0 ? 'text-red' : d > 0 ? 'text-green' : ''}">${d ? (d > 0 ? '+' : '') + fmtNum(d) : '0'}</td><td class="num">${rupiah(opCost(i))}</td><td class="num">${d ? rupiah(d * opCost(i)) : '-'}</td></tr>`; }).join('')}</tbody>
      </table></div>
      <div class="totals">
        <div><span>Barang dihitung</span><span>${sm.counted} dari ${sm.total}</span></div>
        <div><span>Barang selisih</span><span>${sm.diffCount}</span></div>
        <div><span>Kelebihan stok</span><span class="text-green">${rupiah(sm.plus)}</span></div>
        <div><span>Kekurangan stok</span><span class="text-red">− ${rupiah(sm.minus)}</span></div>
        <div class="grand"><span>Selisih bersih</span><span>${rupiah(sm.net)}</span></div>
      </div>
      ${opSigns(['Petugas hitung', 'Pemeriksa', 'Pemilik / Kepala Gudang'])}</div>`;
    openModal('Stok Opname ' + o.no, html + `
      <div class="form-actions no-print"><button class="btn" data-close>Tutup</button><button class="btn" id="csvBtn">⬇ CSV</button><button class="btn btn-primary" id="printBtn">🖨 Cetak Berita Acara</button></div>`,
    (root) => {
      $('#printBtn', root).onclick = () => printHTML($('.print-area', root).outerHTML);
      $('#csvBtn', root).onclick = () => downloadFile(o.no + '.csv', toCSV([['SKU', 'Barang', 'Satuan', 'Sistem', 'Fisik', 'Selisih', 'Harga Pokok', 'Nilai Selisih'],
        ...rows.map((i) => [i.sku || '', i.name, i.unit, i.system, i.counted, opDiff(i), opCost(i), round2(opDiff(i) * opCost(i))])]), 'text/csv');
    }, true);
  }

  // =========================================================
  // MUTASI STOK
  // =========================================================
  // =========================================================
  // RENCANA BELANJA — usulan pembelian ulang dari stok minimum & kecepatan jual
  // =========================================================
  // Kebutuhan (satuan dasar) = stok minimum + rata-rata jual/hari × hari persediaan − stok sekarang.
  // Tanpa penjualan pada periode acuan: isi hingga 2× stok minimum (sama dengan saran transfer stok).
  // Perubahan qty/satuan/centang disimpan sementara selama kebutuhan barang tidak berubah.
  const planEdits = {};
  let planWh = '';
  let planAll = false;

  /** Rata-rata penjualan bersih (dikurangi retur) per hari, satuan dasar, dalam `days` hari terakhir. */
  function salesVelocity(days, wh) {
    const from = addDays(today(), -(days - 1)), to = today();
    const v = {};
    state.sales.forEach((s) => {
      if (s.date < from || s.date > to || (wh && s.warehouseId !== wh)) return;
      s.items.forEach((i) => (v[i.productId] = (v[i.productId] || 0) + bq(i)));
    });
    state.returns.forEach((r) => {
      if (r.kind !== 'sale' || r.date < from || r.date > to || (wh && r.warehouseId !== wh)) return;
      r.items.forEach((i) => (v[i.productId] = (v[i.productId] || 0) - bq(i)));
    });
    Object.keys(v).forEach((k) => (v[k] = Math.max(0, v[k]) / days));
    return v;
  }

  /** Pemasok & harga beli terakhir tiap barang (per satuan), dari faktur pembelian terbaru. */
  function lastBuys() {
    const out = {};
    [...state.purchases].sort((a, b) => (a.date + a.no).localeCompare(b.date + b.no)).forEach((inv) => inv.items.forEach((i) => {
      const o = out[i.productId] || (out[i.productId] = { party: '', price: {} });
      if (inv.party) o.party = inv.party;
      o.price[i.unit || ''] = i.price;
    }));
    return out;
  }
  const supplierOf = (p, lb) => p.supplier || (lb[p.id] || {}).party || '';

  function restockPlan(wh, all) {
    const days = state.settings.planDays, cover = state.settings.planCover;
    const vel = salesVelocity(days, wh);
    const lb = lastBuys();
    return state.products.map((p) => {
      const stock = stockAt(p, wh);
      const incoming = onOrder(p.id, wh);
      const min = p.minStock || 0;
      const avg = vel[p.id] || 0;
      const target = avg > 0 ? min + avg * cover : min * 2;
      const need = Math.ceil(round2(target - stock - incoming));
      const daysLeft = avg > 0 ? Math.max(0, stock) / avg : null;
      const urgent = stock <= min, soon = daysLeft !== null && daysLeft < cover;
      if (need <= 0 || !(urgent || soon || all)) return null;
      // satuan beli: satuan terbesar yang isinya tidak jauh melebihi kebutuhan
      const big = unitsOf(p).slice().sort((a, b) => b.factor - a.factor).find((u) => u.factor <= need * 1.5);
      let unit = big ? big.name : p.unit;
      const e = planEdits[p.id];
      const edited = e && e.need === need ? e : null;
      if (edited && edited.unit) unit = unitDef(p, edited.unit).name;
      const u = unitDef(p, unit);
      const qty = edited && edited.qty > 0 ? edited.qty : Math.ceil(round2(need / u.factor));
      const last = (lb[p.id] || {}).price || {};
      const price = last[u.factor > 1 ? u.name : p.unit] ?? last[''] ?? round2(p.buyPrice * u.factor);
      return { p, stock, incoming, min, avg, need, daysLeft, urgent, unit: u.name, factor: u.factor, qty, price, cost: round2(qty * price),
        supplier: supplierOf(p, lb), on: !(edited && edited.off) };
    }).filter(Boolean).sort((a, b) => (b.urgent - a.urgent) || ((a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9)) || a.p.name.localeCompare(b.p.name));
  }

  /** Kelompokkan baris tercentang per pemasok. */
  function planGroups(rows) {
    const g = new Map();
    rows.filter((r) => r.on && r.qty > 0).forEach((r) => {
      const k = r.supplier.trim().toLowerCase();
      if (!g.has(k)) g.set(k, { supplier: r.supplier.trim(), rows: [] });
      g.get(k).rows.push(r);
    });
    return [...g.values()].map((x) => Object.assign(x, { total: round2(x.rows.reduce((a, r) => a + r.cost, 0)) }))
      .sort((a, b) => (!a.supplier - !b.supplier) || a.supplier.localeCompare(b.supplier));
  }

  const planQtyText = (r) => `${fmtNum(r.qty)} ${r.unit}${r.factor > 1 ? ` (${fmtNum(r.qty * r.factor)} ${r.p.unit})` : ''}`;

  function planWaText(g) {
    const s = state.settings;
    return [
      `Halo ${g.supplier || 'Bapak/Ibu'},`,
      `kami dari *${s.name}* ingin memesan barang berikut:`,
      '',
      ...g.rows.map((r, k) => `${k + 1}. ${r.p.name} — *${fmtNum(r.qty)} ${r.unit}*`),
      '',
      planWh && multiWh() ? `Dikirim ke: ${whName(planWh)}${warehouse(planWh)?.address ? ', ' + warehouse(planWh).address : ''}` : (s.address ? 'Dikirim ke: ' + s.address : ''),
      'Mohon info ketersediaan, total harga & perkiraan waktu kirim. Terima kasih 🙏',
    ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
  }

  function printPlan(g) {
    const s = state.settings;
    printHTML(`<div class="print-area">
      <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center">
        <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
          <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}${s.phone ? ' · ' + esc(s.phone) : ''}</span></div></div>
        <div style="text-align:right"><strong>DAFTAR PESANAN BARANG</strong><br>${fmtDate(today())}</div>
      </div>
      <p>Kepada: <strong>${esc(g.supplier || '—')}</strong>${planWh && multiWh() ? ` · Dikirim ke: <strong>${esc(whName(planWh))}</strong>` : ''}</p>
      <table class="op-sheet"><thead><tr><th>No</th><th>SKU</th><th>Barang</th><th class="num">Jumlah</th><th>Satuan</th><th class="num">Perkiraan Harga</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${g.rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(r.p.sku)}</td><td>${esc(r.p.name)}</td><td class="num">${fmtNum(r.qty)}</td><td>${esc(r.unit)}${r.factor > 1 ? ` (isi ${fmtNum(r.factor)})` : ''}</td><td class="num">${rupiah(r.price)}</td><td class="num">${rupiah(r.cost)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="6" class="num"><strong>Perkiraan total</strong></td><td class="num"><strong>${rupiah(g.total)}</strong></td></tr></tfoot></table>
      <p class="muted" style="font-size:12px">Harga adalah perkiraan dari pembelian terakhir; harga final mengikuti faktur pemasok.</p>
      ${opSigns(['Dipesan oleh', 'Disetujui'])}</div>`);
  }

  /** Kirim pesanan ke pemasok lewat WhatsApp; nomor pemasok disimpan untuk berikutnya. */
  function planWaModal(g, text) {
    openModal('Pesan ke ' + (g.supplier || 'pemasok') + ' via WhatsApp', `
      <form id="f">
        <div class="form-grid">
          <div class="full"><label>No. WhatsApp pemasok</label><input name="phone" type="tel" value="${esc(phoneOf(g.supplier) ? '0' + phoneOf(g.supplier).slice(2) : '')}" placeholder="08xx… (kosongkan untuk memilih kontak di WhatsApp)"></div>
          <div class="full"><label>Isi pesan</label><textarea name="text" rows="${Math.min(18, g.rows.length + 9)}">${esc(text || planWaText(g))}</textarea></div>
        </div>
        ${g.supplier ? '<p class="muted" style="font-size:13px">Nomor akan disimpan untuk pemasok ini.</p>' : ''}
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-wa">📱 Buka WhatsApp</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const ph = normPhone(fd.phone);
        if (fd.phone.trim() && !validPhone(ph)) return toast('Nomor WhatsApp tidak valid.', 'error');
        if (ph && g.supplier) { setPhone(g.supplier, ph); save(); }
        closeModal();
        openWa(ph, fd.text); // tanpa nomor: pilih kontak di WhatsApp
        logAct('Kirim pesanan WA ke ' + (g.supplier || 'pemasok') + ' (' + g.rows.length + ' barang)');
        render();
      };
    });
  }

  function renderPlan(el) {
    const s = state.settings;
    if (planWh && !warehouse(planWh)) planWh = '';
    el.innerHTML = `
      <div class="card plan-head">
        <div class="toolbar" style="margin:0">
          <label class="inline">Acuan penjualan <select id="plDays">${[7, 14, 30, 60, 90].map((d) => `<option value="${d}" ${d === s.planDays ? 'selected' : ''}>${d} hari terakhir</option>`).join('')}</select></label>
          <label class="inline">Stok cukup untuk <input id="plCover" type="number" min="1" max="365" value="${s.planCover}" style="width:70px"> hari</label>
          ${multiWh() ? `<label class="inline">Gudang <select id="plWh"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}" ${w.id === planWh ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>` : ''}
          <label class="inline"><input type="checkbox" id="plAll" ${planAll ? 'checked' : ''}> Tampilkan juga yang belum mendesak</label>
          <span class="spacer"></span>
          <button class="btn btn-sm" id="plReset" title="Buang perubahan jumlah/satuan/centang">↺ Hitung ulang</button>
          <button class="btn btn-sm" id="plCsv">⬇ Export</button>
        </div>
        <p class="muted" style="font-size:13px;margin:8px 0 0">Usulan = stok minimum + rata-rata terjual per hari × ${s.planCover} hari − stok sekarang. Barang yang belum pernah terjual diisi hingga 2× stok minimum. Jumlah, satuan & pemasok bisa diubah.</p>
      </div>
      <div class="table-wrap mt"><table class="plan-table">
        <thead><tr><th><input type="checkbox" id="plChkAll" title="Pilih semua"></th><th>Barang</th><th class="num">Stok</th><th class="num">Min</th><th class="num">Terjual/hari</th><th>Perkiraan habis</th><th>Pemasok</th><th>Pesan</th><th class="num">Perkiraan biaya</th></tr></thead>
        <tbody id="plRows"></tbody>
      </table></div>
      <datalist id="supList">${[...new Set(state.purchases.map((x) => x.party).concat(state.products.map((p) => p.supplier)).filter(Boolean))].sort().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <h3 class="mt">Pesanan per Pemasok</h3>
      <div id="plGroups" class="plan-groups"></div>`;

    let rows = [];
    const draw = () => {
      rows = restockPlan(planWh, planAll);
      $('#plRows').innerHTML = rows.length ? rows.map((r) => {
        const st = r.stock <= 0 ? ['Habis', 'badge-red'] : r.urgent ? ['Di bawah minimum', 'badge-yellow'] : r.daysLeft !== null ? [`± ${fmtNum(Math.floor(r.daysLeft))} hari lagi`, 'badge-blue'] : ['Aman', 'badge-green'];
        return `<tr data-id="${r.p.id}" class="${r.on ? '' : 'plan-off'}">
          <td><input type="checkbox" class="pl-on" ${r.on ? 'checked' : ''}></td>
          <td style="white-space:normal"><strong>${esc(r.p.name)}</strong><br><span class="muted" style="font-size:12px">${esc(r.p.sku)}${r.p.category ? ' · ' + esc(r.p.category) : ''}</span></td>
          <td class="num">${fmtNum(r.stock)} ${esc(r.p.unit)}${unitsOf(r.p).length && r.stock > 0 ? `<br><span class="muted" style="font-size:12px">${esc(fmtUnits(r.p, r.stock))}</span>` : ''}${r.incoming ? `<br><span class="text-blue" style="font-size:12px" title="Masih dalam pesanan pembelian yang belum datang">+${fmtNum(r.incoming)} dipesan</span>` : ''}</td>
          <td class="num muted">${fmtNum(r.min)}</td>
          <td class="num">${r.avg ? fmtNum(round2(r.avg)) : '<span class="muted">—</span>'}</td>
          <td><span class="badge ${st[1]}">${st[0]}</span></td>
          <td><input class="pl-sup" list="supList" value="${esc(r.supplier)}" placeholder="Nama pemasok" style="width:150px"></td>
          <td><div class="qty-unit"><input class="pl-qty" type="number" min="0" step="1" value="${r.qty}" style="width:70px">${unitsOf(r.p).length ? `<select class="pl-unit">${unitOptions(r.p, r.unit)}</select>` : `<span>${esc(r.p.unit)}</span>`}</div>
            <div class="tier-note">kebutuhan ${fmtNum(r.need)} ${esc(r.p.unit)}${r.factor > 1 ? ` · dipesan ${fmtNum(r.qty * r.factor)}` : ''}</div></td>
          <td class="num pl-cost">${rupiah(r.cost)}</td></tr>`;
      }).join('') : `<tr><td colspan="9" class="empty">Belum ada barang yang perlu dibeli 👍${planAll ? '' : '<br><span style="font-size:13px">Centang <em>Tampilkan juga yang belum mendesak</em> untuk melihat usulan lainnya.</span>'}</td></tr>`;
      $('#plChkAll').checked = rows.length > 0 && rows.every((r) => r.on);
      drawGroups();
    };
    const drawGroups = () => {
      const groups = planGroups(rows);
      $('#plGroups').innerHTML = groups.length ? groups.map((g, k) => {
        const ph = phoneOf(g.supplier);
        return `<div class="card plan-group">
          <div class="toolbar" style="margin:0"><div><strong>${g.supplier ? esc(g.supplier) : '<span class="text-red">Pemasok belum diisi</span>'}</strong>
            <div class="muted" style="font-size:13px">${g.rows.length} barang · perkiraan ${rupiah(g.total)}${ph ? ' · ' + fmtPhone(ph) : ''}</div></div>
            <span class="spacer"></span>
            ${canPage('pesanan') ? `<button class="btn btn-sm btn-primary" data-order="${k}" title="Catat pesanan; stok bertambah saat barang diterima">📝 Buat Pesanan</button>` : ''}
            ${canPage('pembelian') ? `<button class="btn btn-sm" data-buy="${k}" title="Barang sudah datang: langsung catat pembelian">🚚 Pembelian</button>` : ''}
            <button class="btn btn-sm btn-wa" data-wa="${k}">📱 Pesan via WA</button>
            <button class="btn btn-sm" data-print="${k}">🖨 Cetak</button></div>
          <div class="plan-items">${g.rows.map((r) => `<span>${esc(r.p.name)} <strong>${esc(planQtyText(r))}</strong></span>`).join('')}</div>
        </div>`;
      }).join('') : '<p class="muted">Centang barang di tabel untuk menyusun pesanan.</p>';
      $('#plGroups').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const g = groups[b.dataset.buy ?? b.dataset.wa ?? b.dataset.print ?? b.dataset.order];
        if (!g) return;
        if (b.dataset.order !== undefined) return orderForm({ supplier: g.supplier, warehouseId: planWh || defaultWh(), items: g.rows.map((r) => ({ productId: r.p.id, qty: r.qty, unit: r.unit, price: r.price })) });
        if (b.dataset.print !== undefined) return printPlan(g);
        if (b.dataset.wa !== undefined) return planWaModal(g);
        invoiceForm('purchase', { party: g.supplier, warehouseId: planWh || defaultWh(), note: 'Dari rencana belanja',
          items: g.rows.map((r) => ({ productId: r.p.id, qty: r.qty, unit: r.unit, price: r.price })) });
      };
    };
    const rowOf = (tr) => rows.find((r) => r.p.id === tr.dataset.id);
    const edit = (r) => (planEdits[r.p.id] = Object.assign({}, planEdits[r.p.id] && planEdits[r.p.id].need === r.need ? planEdits[r.p.id] : {}, { need: r.need }));
    const refreshRow = (tr, r) => {
      r.cost = round2(r.qty * r.price);
      $('.pl-cost', tr).textContent = rupiah(r.cost);
      $('.tier-note', tr).textContent = `kebutuhan ${fmtNum(r.need)} ${r.p.unit}${r.factor > 1 ? ` · dipesan ${fmtNum(r.qty * r.factor)}` : ''}`;
      tr.classList.toggle('plan-off', !r.on);
      drawGroups();
    };
    const tb = $('#plRows');
    tb.addEventListener('input', (e) => {
      const tr = e.target.closest('tr'), r = tr && rowOf(tr);
      if (!r) return;
      if (e.target.classList.contains('pl-qty')) { r.qty = Math.max(0, Math.ceil(num(e.target.value))); edit(r).qty = r.qty; refreshRow(tr, r); }
      if (e.target.classList.contains('pl-sup')) { r.supplier = e.target.value; drawGroups(); }
    });
    tb.addEventListener('change', (e) => {
      const tr = e.target.closest('tr'), r = tr && rowOf(tr);
      if (!r) return;
      if (e.target.classList.contains('pl-on')) { r.on = e.target.checked; edit(r).off = !r.on; refreshRow(tr, r); $('#plChkAll').checked = rows.every((x) => x.on); }
      if (e.target.classList.contains('pl-unit')) {
        const ed = edit(r); ed.unit = e.target.value; delete ed.qty;
        draw();
      }
      if (e.target.classList.contains('pl-sup')) {
        const v = e.target.value.trim();
        const lbParty = (lastBuys()[r.p.id] || {}).party || '';
        if (v === lbParty || !v) delete r.p.supplier; else r.p.supplier = v;
        save();
        draw();
      }
    });
    $('#plChkAll').onchange = (e) => { rows.forEach((r) => { r.on = e.target.checked; edit(r).off = !r.on; }); draw(); };
    $('#plDays').onchange = (e) => { s.planDays = +e.target.value; save(); draw(); };
    $('#plCover').onchange = (e) => { s.planCover = Math.min(365, Math.max(1, Math.round(num(e.target.value)) || 14)); e.target.value = s.planCover; save(); render(); };
    if ($('#plWh')) $('#plWh').onchange = (e) => { planWh = e.target.value; draw(); };
    $('#plAll').onchange = (e) => { planAll = e.target.checked; draw(); };
    $('#plReset').onclick = () => { Object.keys(planEdits).forEach((k) => delete planEdits[k]); draw(); toast('Usulan dihitung ulang'); };
    $('#plCsv').onclick = () => downloadFile('rencana-belanja-' + today() + '.csv', toCSV([
      ['SKU', 'Barang', 'Stok', 'Satuan Dasar', 'Stok Minimum', 'Terjual per Hari', 'Perkiraan Habis (hari)', 'Kebutuhan', 'Pemasok', 'Jumlah Pesan', 'Satuan Pesan', 'Perkiraan Harga', 'Perkiraan Biaya', 'Dipilih'],
      ...rows.map((r) => [r.p.sku, r.p.name, r.stock, r.p.unit, r.min, round2(r.avg), r.daysLeft === null ? '' : Math.floor(r.daysLeft), r.need, r.supplier, r.qty, r.unit, r.price, r.cost, r.on ? 'Ya' : 'Tidak']),
    ]), 'text/csv');
    draw();
  }

  function renderStock(el) {
    el.innerHTML = `
      <div class="toolbar">
        <select id="pf"><option value="">Semua barang</option>${state.products.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <select id="tf"><option value="">Semua jenis</option><option value="in">Masuk</option><option value="out">Keluar</option></select>
        ${multiWh() ? `<select id="wf"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>` : ''}
        <input type="date" id="from"><span class="muted">s/d</span><input type="date" id="to">
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Tanggal</th><th>Barang</th>${multiWh() ? '<th>Gudang</th>' : ''}<th>Jenis</th><th class="num">Jumlah</th><th>Referensi</th><th>Keterangan</th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const labels = { in: ['Masuk', 'badge-green'], out: ['Keluar', 'badge-red'], 'adj-in': ['Penyesuaian +', 'badge-blue'], 'adj-out': ['Penyesuaian −', 'badge-yellow'], 'trf-in': ['Transfer masuk', 'badge-blue'], 'trf-out': ['Transfer keluar', 'badge-yellow'], 'ret-in': ['Retur penjualan', 'badge-blue'], 'ret-out': ['Retur pembelian', 'badge-yellow'] };
    const draw = () => {
      const pf = $('#pf').value, tf = $('#tf').value, from = $('#from').value, to = $('#to').value, wf = $('#wf') ? $('#wf').value : '';
      const list = state.movements.filter((m) =>
        (!pf || m.productId === pf) && (!wf || m.warehouseId === wf) &&
        (!tf || m.type.endsWith(tf)) &&
        (!from || m.date >= from) && (!to || m.date <= to)
      ).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      $('#rows').innerHTML = list.length ? list.map((m) => {
        const p = product(m.productId);
        const [lbl, cls] = labels[m.type] || [m.type, ''];
        const sign = m.type.endsWith('in') ? '+' : '−';
        return `<tr><td>${fmtDate(m.date)}</td><td>${esc(p ? p.name : '(dihapus)')}</td>${multiWh() ? `<td>${esc(whName(m.warehouseId))}</td>` : ''}<td><span class="badge ${cls}">${lbl}</span></td>
          <td class="num">${sign}${fmtNum(m.qty)} ${esc(p ? p.unit : '')}</td><td>${esc(m.ref) || '-'}</td><td>${esc(m.note)}</td></tr>`;
      }).join('') : `<tr><td colspan="${multiWh() ? 7 : 6}" class="empty">Belum ada mutasi stok.</td></tr>`;
    };
    draw();
    ['pf', 'tf', 'wf', 'from', 'to'].forEach((id) => $('#' + id) && $('#' + id).addEventListener('input', draw));
  }

  // =========================================================
  // GUDANG
  // =========================================================
  function renderWarehouses(el) {
    const whs = warehouses();
    el.innerHTML = `
      <div class="toolbar"><span class="muted">Kelola gudang, toko/cabang, atau rak penyimpanan. Stok setiap barang dicatat per lokasi.</span>
        <span class="spacer"></span><a class="btn" href="#transfer">🔁 Transfer Stok</a><button class="btn btn-primary" id="addWh">+ Tambah Gudang</button></div>
      <div class="grid grid-4">${whs.map((w) => {
        const items = state.products.filter((p) => stockAt(p, w.id) > 0);
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:start;gap:8px">
            <div><div style="font-weight:700;font-size:15px">${esc(w.name)}</div><div class="muted" style="font-size:12px">${esc(w.code || '')}${w.address ? ' · ' + esc(w.address) : ''}</div></div>
            ${w.isDefault ? '<span class="badge badge-blue">Default</span>' : ''}${w.id === posWh() ? '<span class="badge badge-green">Kasir</span>' : ''}
          </div>
          <div class="stat-value" style="font-size:20px">${rupiah(inventoryValue(w.id))}</div>
          <div class="stat-sub">${items.length} jenis barang · ${fmtNum(items.reduce((a, p) => a + stockAt(p, w.id), 0))} unit</div>
          <div class="toolbar" style="margin:12px 0 0">
            <button class="btn btn-sm" data-edit="${w.id}">Edit</button>
            ${w.isDefault ? '' : `<button class="btn btn-sm" data-def="${w.id}">Jadikan default</button>`}
            ${w.isDefault ? '' : `<button class="btn btn-sm" data-del="${w.id}">Hapus</button>`}
          </div>
        </div>`;
      }).join('')}</div>

      <div class="card mt">
        <div class="toolbar"><h3 style="margin:0">Stok per Gudang</h3><span class="spacer"></span>
          <input type="search" id="mq" placeholder="Cari barang…">
          <label style="margin:0;display:flex;gap:6px;align-items:center;color:var(--text)"><input type="checkbox" id="mlow" style="width:auto">Hanya stok menipis</label>
          <button class="btn btn-sm" id="mcsv">⬇ CSV</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Barang</th>${whs.map((w) => `<th class="num">${esc(w.name)}</th>`).join('')}<th class="num">Total</th><th class="num">Minimum</th><th></th></tr></thead>
          <tbody id="mrows"></tbody>
        </table></div>
        <div class="muted" style="font-size:12px;margin-top:8px">Stok minimum berlaku untuk total semua gudang. Klik angka untuk menyesuaikan stok di gudang tersebut.</div>
      </div>`;

    const draw = () => {
      const q = $('#mq').value.toLowerCase(), low = $('#mlow').checked;
      const list = state.products.filter((p) => (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) && (!low || p.stock <= p.minStock))
        .sort((a, b) => a.name.localeCompare(b.name));
      $('#mrows').innerHTML = list.length ? list.map((p) => `<tr>
        <td><strong>${esc(p.name)}</strong><div class="muted" style="font-size:11px">${esc(p.sku)}</div></td>
        ${whs.map((w) => { const q2 = stockAt(p, w.id); return `<td class="num"><button class="cell-btn ${q2 <= 0 ? 'muted' : ''}" data-adj="${p.id}" data-wh="${w.id}">${fmtNum(q2)}</button></td>`; }).join('')}
        <td class="num"><span class="badge ${p.stock <= 0 ? 'badge-red' : p.stock <= p.minStock ? 'badge-yellow' : 'badge-green'}">${fmtNum(p.stock)} ${esc(p.unit)}</span></td>
        <td class="num muted">${fmtNum(p.minStock)}</td>
        <td class="actions">${whs.length > 1 && p.stock > 0 ? `<button class="btn btn-sm" data-trf="${p.id}">Transfer</button>` : ''}</td>
      </tr>`).join('') : `<tr><td colspan="${whs.length + 4}" class="empty">Tidak ada barang.</td></tr>`;
    };
    draw();
    $('#mq').oninput = draw; $('#mlow').onchange = draw;
    $('#mrows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.adj) adjustForm(product(b.dataset.adj), b.dataset.wh);
      if (b.dataset.trf) {
        const p = product(b.dataset.trf);
        const from = warehouses().filter((w) => stockAt(p, w.id) > 0).sort((a, c) => stockAt(p, c.id) - stockAt(p, a.id))[0];
        transferForm({ from: from.id, items: [{ productId: p.id, qty: '' }] });
      }
    };
    $('#mcsv').onclick = () => {
      const rows = [['SKU', 'Barang', ...whs.map((w) => w.name), 'Total', 'Minimum']];
      state.products.forEach((p) => rows.push([p.sku, p.name, ...whs.map((w) => stockAt(p, w.id)), p.stock, p.minStock]));
      downloadFile('stok-per-gudang.csv', toCSV(rows), 'text/csv');
    };
    $('#addWh').onclick = () => warehouseForm();
    el.querySelector('.grid').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const w = warehouse(b.dataset.edit || b.dataset.def || b.dataset.del);
      if (b.dataset.edit) warehouseForm(w);
      if (b.dataset.def) { state.warehouses.forEach((x) => (x.isDefault = x.id === w.id)); save(); render(); toast(w.name + ' jadi gudang default'); }
      if (b.dataset.del) {
        const left = state.products.filter((p) => stockAt(p, w.id) !== 0);
        if (left.length) return toast(`Masih ada stok ${left.length} barang di ${w.name}. Pindahkan dulu lewat Transfer Stok.`, 'error');
        if (held.some((h) => heldWh(h) === w.id)) return toast('Masih ada transaksi kasir ditahan di gudang ini.', 'error');
        if (!allowDel(`Hapus ${w.name}? Riwayat transaksinya tetap tersimpan.`)) return;
        w.deleted = true; w.isDefault = false;
        if (state.settings.posWarehouse === w.id) state.settings.posWarehouse = '';
        save(); render(); toast(w.name + ' dihapus');
      }
    };
  }

  function warehouseForm(w) {
    const isNew = !w;
    w = w || { name: '', code: '', address: '' };
    openModal(isNew ? 'Tambah Gudang / Lokasi' : 'Edit Gudang', `
      <form id="wf" class="form-grid">
        <div class="full"><label>Nama</label><input name="name" value="${esc(w.name)}" required placeholder="mis. Toko Depan, Gudang Belakang, Cabang Cimahi"></div>
        <div><label>Kode singkat</label><input name="code" value="${esc(w.code)}" maxlength="6" placeholder="mis. TKO"></div>
        <div><label>Alamat (opsional)</label><input name="address" value="${esc(w.address)}"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#wf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const name = fd.name.trim();
        if (warehouses().some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== w.id)) return toast('Nama gudang sudah dipakai.', 'error');
        const code = (fd.code.trim() || name.replace(/[^A-Za-z]/g, '').slice(0, 3)).toUpperCase();
        if (isNew) state.warehouses.push({ id: uid(), name, code, address: fd.address.trim(), isDefault: false });
        else Object.assign(w, { name, code, address: fd.address.trim() });
        save(); closeModal(); render(); toast('Gudang disimpan');
      };
    });
  }

  // =========================================================
  // TRANSFER STOK
  // =========================================================
  function renderTransfers(el) {
    if (!multiWh()) {
      el.innerHTML = `<div class="card" style="max-width:560px"><h3>Transfer stok butuh minimal 2 gudang</h3>
        <p class="muted">Tambahkan gudang atau lokasi lain (misalnya "Toko Depan" dan "Gudang Belakang"), lalu pindahkan stok antar lokasi dari sini.</p>
        <a class="btn btn-primary" href="#gudang">Kelola Gudang</a></div>`;
      return;
    }
    el.innerHTML = `
      <div class="toolbar">
        <input type="search" id="q" placeholder="Cari no. / barang…">
        <select id="wf"><option value="">Semua gudang</option>${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <input type="date" id="from"><span class="muted">s/d</span><input type="date" id="to">
        <span class="spacer"></span>
        <button class="btn btn-primary" id="addBtn">+ Transfer Baru</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>No.</th><th>Tanggal</th><th>Dari</th><th></th><th>Ke</th><th>Barang</th><th class="num">Total Unit</th><th>Catatan</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const draw = () => {
      const q = $('#q').value.toLowerCase(), wf = $('#wf').value, from = $('#from').value, to = $('#to').value;
      const list = state.transfers.filter((t) =>
        (!q || t.no.toLowerCase().includes(q) || t.items.some((i) => i.name.toLowerCase().includes(q))) &&
        (!wf || t.from === wf || t.to === wf) && (!from || t.date >= from) && (!to || t.date <= to)
      ).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
      $('#rows').innerHTML = list.length ? list.map((t) => `<tr>
        <td><strong>${esc(t.no)}</strong></td><td>${fmtDate(t.date)}</td><td>${esc(whName(t.from))}</td><td class="muted">→</td><td>${esc(whName(t.to))}</td>
        <td style="white-space:normal;max-width:320px;font-size:12px">${t.items.map((i) => `${esc(i.name)} ×${fmtNum(i.qty)}`).join(', ')}</td>
        <td class="num">${fmtNum(t.items.reduce((a, i) => a + i.qty, 0))}</td><td>${esc(t.note)}</td>
        <td class="actions"><button class="btn btn-sm" data-view="${t.id}">Lihat</button><button class="btn btn-sm" data-del="${t.id}">Hapus</button></td>
      </tr>`).join('') : '<tr><td colspan="9" class="empty">Belum ada transfer stok.</td></tr>';
    };
    draw();
    ['q', 'wf', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => transferForm();
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const t = state.transfers.find((x) => x.id === (b.dataset.view || b.dataset.del));
      if (b.dataset.view) viewTransfer(t);
      if (b.dataset.del) deleteTransfer(t);
    };
  }

  function transferForm(preset = {}) {
    const whs = warehouses();
    const from0 = preset.from || defaultWh();
    const to0 = (whs.find((w) => w.id !== from0) || whs[0]).id;
    const options = (wh) => '<option value="">— pilih barang —</option>' + state.products.filter((p) => stockAt(p, wh) > 0).sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${p.id}">${esc(p.name)} — ada ${fmtNum(stockAt(p, wh))} ${esc(p.unit)}</option>`).join('');
    openModal('Transfer Stok Baru', `
      <form id="tf">
        <div class="form-grid">
          <div><label>Dari gudang</label><select name="from">${whs.map((w) => `<option value="${w.id}" ${w.id === from0 ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
          <div><label>Ke gudang</label><select name="to">${whs.map((w) => `<option value="${w.id}" ${w.id === to0 ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
          <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
          <div><label>Catatan</label><input name="note" placeholder="mis. Isi ulang etalase"></div>
        </div>
        <div class="table-wrap mt"><table class="items-table">
          <thead><tr><th style="width:60%">Barang</th><th class="num">Jumlah</th><th class="num">Sisa di asal</th><th></th></tr></thead>
          <tbody id="titems"></tbody>
        </table></div>
        <div class="toolbar mt"><button type="button" class="btn btn-sm" id="taddRow">+ Tambah baris</button>
          <button type="button" class="btn btn-sm" id="tlow" title="Isi otomatis barang yang stoknya di gudang tujuan di bawah minimum">⚡ Isi barang yang menipis di tujuan</button></div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">🔁 Simpan Transfer</button></div>
      </form>`, (root) => {
      const tbody = $('#titems', root);
      const fromSel = $('[name=from]', root), toSel = $('[name=to]', root);
      const addRow = (pid = '', qty = '') => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><select class="tpid">${options(fromSel.value)}</select></td>
          <td><input class="tqty" type="number" min="0.01" step="any" value="${qty}" style="width:90px"></td>
          <td class="num tleft muted">-</td><td><button type="button" class="icon-btn trm">✕</button></td>`;
        tbody.appendChild(tr);
        $('.tpid', tr).value = pid;
        upd(tr);
      };
      const upd = (tr) => {
        const p = product($('.tpid', tr).value);
        $('.tleft', tr).textContent = p ? fmtNum(stockAt(p, fromSel.value) - num($('.tqty', tr).value)) + ' ' + p.unit : '-';
        $('.tleft', tr).classList.toggle('text-red', !!p && num($('.tqty', tr).value) > stockAt(p, fromSel.value));
      };
      (preset.items && preset.items.length ? preset.items : [{}]).forEach((i) => addRow(i.productId || '', i.qty || ''));
      fromSel.onchange = () => {
        if (fromSel.value === toSel.value) toSel.value = (whs.find((w) => w.id !== fromSel.value) || {}).id;
        $$('tr', tbody).forEach((tr) => { const v = $('.tpid', tr).value; $('.tpid', tr).innerHTML = options(fromSel.value); $('.tpid', tr).value = v; upd(tr); });
      };
      tbody.addEventListener('input', (e) => upd(e.target.closest('tr')));
      tbody.addEventListener('click', (e) => { if (e.target.classList.contains('trm') && $$('tr', tbody).length > 1) e.target.closest('tr').remove(); });
      $('#taddRow', root).onclick = () => addRow();
      $('#tlow', root).onclick = () => {
        // tujuan: penuhi hingga 2× stok minimum, sebatas yang tersedia di gudang asal
        const picks = state.products.map((p) => {
          const need = p.minStock * 2 - stockAt(p, toSel.value);
          return [p, Math.min(need, stockAt(p, fromSel.value))];
        }).filter(([, q]) => q > 0);
        if (!picks.length) return toast('Tidak ada barang menipis yang bisa diisi dari ' + whName(fromSel.value) + '.', 'error');
        tbody.innerHTML = '';
        picks.forEach(([p, q]) => addRow(p.id, Math.floor(q) || q));
        toast(picks.length + ' barang ditambahkan');
      };
      $('#tf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        if (fd.from === fd.to) return toast('Gudang asal dan tujuan harus berbeda.', 'error');
        const map = new Map();
        $$('tr', tbody).forEach((tr) => {
          const pid = $('.tpid', tr).value, qty = num($('.tqty', tr).value);
          if (pid && qty > 0) map.set(pid, (map.get(pid) || 0) + qty);
        });
        if (!map.size) return toast('Isi minimal satu barang dan jumlahnya.', 'error');
        for (const [pid, qty] of map) {
          const p = product(pid);
          if (qty > stockAt(p, fd.from)) return toast(`Stok "${p.name}" di ${whName(fd.from)} hanya ${fmtNum(stockAt(p, fd.from))}.`, 'error');
          if (fd.from === posWh() && qty > stockAt(p, fd.from) - heldQty(pid, fd.from)) return toast(`Sebagian stok "${p.name}" sedang dipesan transaksi kasir yang ditahan.`, 'error');
        }
        const t = createTransfer(fd.date, fd.from, fd.to, [...map].map(([productId, qty]) => ({ productId, qty })), fd.note.trim());
        save(); closeModal(); render(); toast('Transfer ' + t.no + ' tersimpan');
        viewTransfer(t);
      };
    }, true);
  }

  function createTransfer(date, from, to, items, note) {
    state.counters.transfer = (state.counters.transfer || 0) + 1;
    const no = 'TRF-' + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.transfer);
    const t = { id: uid(), no, date, from, to, note: note || '', items: [], by: who() };
    items.forEach(({ productId, qty }) => {
      const p = product(productId);
      const moved = p.trackExp ? takeBatches(p, from, qty) : [];
      moved.forEach((m) => state.batches.push({ id: uid(), productId: p.id, warehouseId: to, exp: m.exp, qty: m.qty, date, ref: t.id, src: 'transfer', from: m.id }));
      changeStock(p, from, -qty);
      changeStock(p, to, qty);
      addMovement(p.id, 'trf-out', qty, date, no, 'Transfer ke ' + whName(to), from);
      addMovement(p.id, 'trf-in', qty, date, no, 'Transfer dari ' + whName(from), to);
      t.items.push({ productId: p.id, name: p.name, unit: p.unit, qty });
    });
    state.transfers.push(t);
    return t;
  }

  function deleteTransfer(t) {
    for (const i of t.items) {
      const p = product(i.productId);
      if (p && stockAt(p, t.to) < i.qty) return toast(`Tidak bisa dibatalkan: stok "${p.name}" di ${whName(t.to)} sudah terpakai.`, 'error');
    }
    if (!allowDel(`Batalkan ${t.no}? Stok dikembalikan ke ${whName(t.from)}.`)) return;
    t.items.forEach((i) => { const p = product(i.productId); if (p) { changeStock(p, t.to, -i.qty); changeStock(p, t.from, i.qty); } });
    state.batches.filter((b) => b.ref === t.id).forEach((b) => { const src = state.batches.find((x) => x.id === b.from); if (src) src.qty = round2(src.qty + b.qty); });
    state.batches = state.batches.filter((b) => b.ref !== t.id);
    state.movements = state.movements.filter((m) => m.ref !== t.no);
    state.transfers = state.transfers.filter((x) => x.id !== t.id);
    save(); render(); toast(t.no + ' dibatalkan');
  }

  /** Detail transfer + cetak surat jalan. */
  function viewTransfer(t) {
    const s = state.settings;
    const fromW = warehouse(t.from) || {}, toW = warehouse(t.to) || {};
    openModal('Transfer ' + t.no, `
      <div class="print-area">
        <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center">
          <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
            <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}</span></div></div>
          <div style="text-align:right"><strong>SURAT JALAN / TRANSFER STOK</strong><br>${esc(t.no)}<br>${fmtDate(t.date)}</div>
        </div>
        <div class="form-grid mt" style="grid-template-columns:1fr 1fr">
          <div class="card" style="padding:10px"><div class="muted" style="font-size:12px">Dari</div><strong>${esc(whName(t.from))}</strong><div class="muted" style="font-size:12px">${esc(fromW.address || '')}</div></div>
          <div class="card" style="padding:10px"><div class="muted" style="font-size:12px">Ke</div><strong>${esc(whName(t.to))}</strong><div class="muted" style="font-size:12px">${esc(toW.address || '')}</div></div>
        </div>
        <div class="table-wrap mt"><table>
          <thead><tr><th>No.</th><th>Barang</th><th class="num">Jumlah</th><th>Diterima (cek)</th></tr></thead>
          <tbody>${t.items.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.name)}</td><td class="num">${fmtNum(i.qty)} ${esc(i.unit)}</td><td>☐</td></tr>`).join('')}</tbody>
        </table></div>
        ${t.note ? `<p class="muted">Catatan: ${esc(t.note)}</p>` : ''}
        <div class="sign-row">${['Dikirim oleh', 'Dibawa oleh', 'Diterima oleh'].map((l) => `<div><div>${l}</div><div style="height:56px"></div><div>(____________________)</div></div>`).join('')}</div>
      </div>
      <div class="form-actions no-print"><button class="btn" data-close>Tutup</button><button class="btn btn-primary" id="printBtn">🖨 Cetak Surat Jalan</button></div>`,
    (root) => { $('#printBtn', root).onclick = () => printHTML($('.print-area', root).outerHTML); });
  }

  // =========================================================
  // PENJUALAN & PEMBELIAN (form faktur dengan banyak item)
  // =========================================================
  function renderSales(el) { renderInvoices(el, 'sale'); }
  function renderPurchases(el) { renderInvoices(el, 'purchase'); }

  function renderInvoices(el, kind) {
    const isSale = kind === 'sale';
    const list = isSale ? state.sales : state.purchases;
    el.innerHTML = `
      <div class="toolbar">
        <input type="search" id="q" placeholder="Cari no. faktur / ${isSale ? 'pelanggan' : 'pemasok'}...">
        <input type="date" id="from"><span class="muted">s/d</span><input type="date" id="to">
        <span class="spacer"></span>
        <button class="btn" id="exportBtn">⬇ Export CSV</button>
        <button class="btn btn-primary" id="addBtn">+ ${isSale ? 'Penjualan Baru' : 'Pembelian Baru'}</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>No. Faktur</th><th>Tanggal</th><th>${isSale ? 'Pelanggan' : 'Pemasok'}</th><th class="num">Item</th><th class="num">Total</th>${isSale && can('profit') ? '<th class="num">Laba Kotor</th>' : ''}<th class="num">Sisa Tagihan</th><th>Status</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const filtered = () => {
      const q = $('#q').value.toLowerCase(), from = $('#from').value, to = $('#to').value;
      return list.filter((s) =>
        (!q || s.no.toLowerCase().includes(q) || (s.party || '').toLowerCase().includes(q)) &&
        (!from || s.date >= from) && (!to || s.date <= to)
      ).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
    };
    const draw = () => {
      const rows = filtered();
      $('#rows').innerHTML = rows.length ? rows.map((s) => {
        const profit = isSale ? invoiceProfit(s) : 0;
        const so = s.orderId && state.orders.find((x) => x.id === s.orderId);
        return `<tr><td><strong>${esc(s.no)}</strong>${so ? `<div class="muted" style="font-size:12px">📝 ${esc(so.no)}</div>` : ''}</td><td>${fmtDate(s.date)}</td><td>${esc(s.party) || '<span class="muted">Umum</span>'}</td>
          <td class="num">${s.items.length}</td><td class="num">${rupiah(s.total)}</td>
          ${isSale && can('profit') ? `<td class="num ${profit < 0 ? 'text-red' : 'text-green'}">${rupiah(profit)}</td>` : ''}
          <td class="num">${remainingOf(s) > 0 ? rupiah(remainingOf(s)) : '<span class="muted">-</span>'}</td>
          <td><span class="badge ${statusOf(s)[1]}">${statusOf(s)[0]}</span>${s.returned ? ` <span class="badge badge-gray" title="Retur ${rupiah(s.returned)}">↩ retur</span>` : ''}${s.dueDate && remainingOf(s) > 0 ? `<div class="muted" style="font-size:11px">tempo ${fmtDate(s.dueDate)}</div>` : ''}</td>
          <td class="actions"><button class="btn btn-sm" data-view="${s.id}">Lihat</button><button class="btn btn-sm" data-del="${s.id}">Hapus</button></td></tr>`;
      }).join('') : `<tr><td colspan="9" class="empty">Belum ada data ${isSale ? 'penjualan' : 'pembelian'}.</td></tr>`;
    };
    draw();
    ['q', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => {
      if (!state.products.length) return toast('Tambahkan data barang terlebih dahulu.', 'error');
      invoiceForm(kind);
    };
    $('#exportBtn').onclick = () => {
      const rows = [['No', 'Tanggal', isSale ? 'Pelanggan' : 'Pemasok', 'Barang', 'Qty', 'Satuan', 'Harga', 'Subtotal', 'Diskon Faktur', 'Total Faktur', 'Dibayar', 'Sisa', 'Jatuh Tempo', 'Status']];
      filtered().forEach((s) => s.items.forEach((i, idx) => rows.push([s.no, s.date, s.party, i.name, i.qty, i.unit || '', i.price, i.qty * i.price,
        idx === 0 ? s.discount : '', idx === 0 ? s.total : '', idx === 0 ? paidOf(s) : '', idx === 0 ? remainingOf(s) : '', idx === 0 ? (s.dueDate || '') : '', idx === 0 ? statusOf(s)[0] : ''])));
      downloadFile(isSale ? 'penjualan.csv' : 'pembelian.csv', toCSV(rows), 'text/csv');
    };
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const inv = list.find((s) => s.id === (b.dataset.view || b.dataset.del));
      if (b.dataset.view) viewInvoice(kind, inv);
      if (b.dataset.del) deleteInvoice(kind, inv);
    };
  }

  /** pre (opsional): isian awal {party, warehouseId, note, items:[{productId, qty, unit, price}]} */
  function invoiceForm(kind, pre) {
    const isSale = kind === 'sale';
    const startWh = (pre && pre.warehouseId && warehouse(pre.warehouseId) && pre.warehouseId) || (isSale ? posWh() : defaultWh());
    const optionsFor = (wh) => state.products.slice().sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.sku)}) — stok ${fmtNum(stockAt(p, wh))}</option>`).join('');
    let productOptions = optionsFor(startWh);
    const ord = !isSale && pre && pre.orderId ? state.orders.find((x) => x.id === pre.orderId) : null;
    openModal(isSale ? 'Penjualan Baru' : ord ? 'Terima Barang — ' + ord.no : 'Pembelian Baru', `
      <form id="f">
        <div class="form-grid">
          <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
          <div><label>${isSale ? 'Pelanggan' : 'Pemasok'}</label><input name="party" placeholder="${isSale ? 'Umum' : 'Nama pemasok'}" list="partyList" autocomplete="off">${partyDatalist(isSale ? 'sale' : 'purchase')}</div>
          ${whSelect('warehouseId', startWh, isSale ? 'Ambil stok dari gudang' : 'Masukkan ke gudang')}
          ${ord ? `<div class="full credit-box">📦 Penerimaan pesanan <strong>${esc(ord.no)}</strong>. Sesuaikan jumlah & harga dengan barang dan faktur yang benar-benar datang; sisa yang belum dikirim tetap tercatat di pesanan.</div>` : ''}
        </div>
        <div class="table-wrap mt"><table class="items-table">
          <thead><tr><th style="width:45%">Barang</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th><th></th></tr></thead>
          <tbody id="items"></tbody>
        </table></div>
        <button type="button" class="btn btn-sm mt" id="addItem">+ Tambah baris</button>
        <div class="form-grid mt">
          <div><label>Diskon (Rp)</label><input name="discount" type="number" min="0" step="any" value="0"></div>
          <div><label>Status Pembayaran</label><select name="payType"><option value="cash">Lunas (bayar penuh)</option><option value="credit">Tempo / Kredit</option></select></div>
          <div class="credit" hidden><label>Uang Muka / DP (Rp)</label><input name="dp" type="number" min="0" step="any" value="0"></div>
          <div class="credit" hidden><label>Jatuh Tempo</label><input name="dueDate" type="date" value="${addDays(today(), 30)}"></div>
          ${isSale ? '<div class="credit" hidden><label>No. WhatsApp Pelanggan (untuk pengingat)</label><input name="phone" type="tel" placeholder="08xx..."></div>' : ''}
          ${isSale ? '<div class="full credit" hidden id="creditInfo"></div>' : ''}
          <div class="pay-method"><label>Metode Pembayaran</label><select name="method">${METHOD_OPTIONS}</select></div>
          <div class="full"><label>Catatan</label><input name="note"></div>
        </div>
        <div class="totals">
          <div><span>Subtotal</span><span id="sub">Rp 0</span></div>
          <div class="grand"><span>Total</span><span id="grand">Rp 0</span></div>
          <div class="credit" hidden><span>Sisa ${isSale ? 'piutang' : 'utang'}</span><span id="rest" class="text-red">Rp 0</span></div>
        </div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan ${isSale ? 'Penjualan' : 'Pembelian'}</button></div>
      </form>`, (root) => {
      const tbody = $('#items', root);
      const whIn = $('[name=warehouseId]', root);
      if (whIn) whIn.onchange = () => {
        productOptions = optionsFor(whIn.value);
        $$('.pid', tbody).forEach((sel) => { const v = sel.value; sel.innerHTML = '<option value="">— pilih barang —</option>' + productOptions; sel.value = v; });
      };
      const addRow = () => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><select class="pid" required><option value="">— pilih barang —</option>${productOptions}</select>${isSale ? '' : '<label class="exp-in" hidden>ED <input type="date" class="exp" title="Tanggal kedaluwarsa barang yang diterima"></label>'}</td>
          <td><div class="qty-unit"><input class="qty" type="number" min="0.01" step="any" value="1" style="width:80px" required><select class="unit" hidden></select></div></td>
          <td><input class="price" type="number" min="0" step="any" value="0" style="width:120px" required data-auto="1"><div class="tier-note"></div></td>
          <td class="num line">Rp 0</td>
          <td><button type="button" class="icon-btn rm" title="Hapus baris">✕</button></td>`;
        tbody.appendChild(tr);
      };
      const recalc = () => {
        let sub = 0;
        $$('tr', tbody).forEach((tr) => {
          const line = num($('.qty', tr).value) * num($('.price', tr).value);
          $('.line', tr).textContent = rupiah(line);
          sub += line;
        });
        const disc = num($('[name=discount]', root).value);
        $('#sub', root).textContent = rupiah(sub);
        const total = Math.max(0, sub - disc);
        $('#grand', root).textContent = rupiah(total);
        const rest = Math.max(0, total - num($('[name=dp]', root).value));
        $('#rest', root).textContent = rupiah(rest);
        const info = $('#creditInfo', root);
        if (info) {
          const party = $('[name=party]', root).value.trim();
          if (!party) info.innerHTML = '<div class="muted" style="font-size:13px">Isi nama pelanggan untuk melihat batas kreditnya.</div>';
          else {
            const c = creditCheck(party, rest);
            const bad = c.problems.length > 0;
            info.innerHTML = `<div class="credit-box ${bad ? 'bad' : ''}">
              <div><strong>Batas kredit ${esc(party)}:</strong> ${c.limit === null ? 'tanpa batas' : rupiah(c.limit)}${customLimitOf(party) === null && c.limit !== null ? ' <span class="muted">(default)</span>' : ''}
              · terpakai ${rupiah(c.used)}${c.avail !== null ? ' · sisa <strong>' + rupiah(c.avail) + '</strong>' : ''}</div>
              ${bad ? c.problems.map((x) => `<div>⚠️ ${esc(x)}</div>`).join('') + `<div style="font-size:12px">${state.settings.creditMode === 'block' ? 'Transaksi tempo akan ditolak. Kurangi jumlah, tambah DP, atau naikkan batas kredit di menu Piutang → Pelanggan & Limit.' : 'Anda akan diminta konfirmasi saat menyimpan.'}</div>` : ''}
            </div>`;
          }
        }
      };
      const togglePay = () => {
        const credit = $('[name=payType]', root).value === 'credit';
        $$('.credit', root).forEach((x) => (x.hidden = !credit));
        $('.pay-method', root).hidden = credit && num($('[name=dp]', root).value) <= 0;
        recalc();
      };
      $('[name=payType]', root).addEventListener('change', togglePay);
      const phoneInput = $('[name=phone]', root);
      if (phoneInput) $('[name=party]', root).addEventListener('change', (e) => { if (!phoneInput.value) phoneInput.value = phoneOf(e.target.value); });
      $('[name=party]', root).addEventListener('input', recalc);
      $('[name=dp]', root).addEventListener('input', togglePay);
      addRow();
      $('#addItem', root).onclick = () => { addRow(); recalc(); };
      // Harga jual otomatis (eceran/grosir sesuai jumlah) selama belum diubah manual
      const autoPrice = (tr) => {
        const p = product($('.pid', tr).value);
        const pr = $('.price', tr), note = $('.tier-note', tr);
        if (!p) { note.textContent = ''; return; }
        const u = unitDef(p, $('.unit', tr).value);
        const qty = num($('.qty', tr).value);
        if (!isSale) { if (pr.dataset.auto === '1') pr.value = round2(p.buyPrice * u.factor); note.textContent = u.factor > 1 ? `= ${fmtNum(qty * u.factor)} ${p.unit}` : ''; return; }
        if (pr.dataset.auto === '1') pr.value = unitPrice(p, u, qty);
        if (u.factor > 1) { note.textContent = `= ${fmtNum(qty * u.factor)} ${p.unit}`; return; }
        const nt = nextTier(p, qty);
        note.innerHTML = pr.dataset.auto !== '1' ? (tiersOf(p).length ? `<a href="#" class="tier-reset">pakai harga otomatis</a>` : '')
          : priceFor(p, qty) < p.sellPrice ? '<span class="text-green">harga grosir</span>' : nt ? `≥${fmtNum(nt.min)}: ${rupiah(nt.price)}` : '';
      };
      tbody.addEventListener('change', (e) => {
        const tr = e.target.closest('tr');
        if (e.target.classList.contains('pid')) {
          const p = product(e.target.value), us = $('.unit', tr);
          us.innerHTML = p ? unitOptions(p, p.unit) : '';
          us.hidden = !p || !unitsOf(p).length;
          if ($('.exp-in', tr)) $('.exp-in', tr).hidden = !p || !p.trackExp;
        }
        if (e.target.classList.contains('pid') || e.target.classList.contains('unit')) { $('.price', tr).dataset.auto = '1'; autoPrice(tr); }
        recalc();
      });
      tbody.addEventListener('input', (e) => {
        const tr = e.target.closest('tr');
        if (e.target.classList.contains('price')) e.target.dataset.auto = '0';
        if (tr) autoPrice(tr);
        recalc();
      });
      tbody.addEventListener('click', (e) => {
        if (!e.target.classList.contains('tier-reset')) return;
        e.preventDefault();
        const tr = e.target.closest('tr');
        $('.price', tr).dataset.auto = '1'; autoPrice(tr); recalc();
      });
      tbody.addEventListener('click', (e) => {
        if (e.target.classList.contains('rm')) {
          if ($$('tr', tbody).length > 1) e.target.closest('tr').remove();
          recalc();
        }
      });
      $('[name=discount]', root).addEventListener('input', recalc);
      if (pre) {
        if (pre.party) $('[name=party]', root).value = pre.party;
        if (pre.note) $('[name=note]', root).value = pre.note;
        if (pre.items && pre.items.length) {
          tbody.innerHTML = '';
          pre.items.forEach((it) => {
            const p = product(it.productId);
            if (!p) return;
            addRow();
            const tr = tbody.lastElementChild;
            $('.pid', tr).value = p.id;
            const us = $('.unit', tr);
            us.innerHTML = unitOptions(p, unitDef(p, it.unit).name);
            us.hidden = !unitsOf(p).length;
            if ($('.exp-in', tr)) $('.exp-in', tr).hidden = !p.trackExp;
            $('.qty', tr).value = it.qty;
            if (it.price !== undefined) { $('.price', tr).value = it.price; $('.price', tr).dataset.auto = '0'; }
            autoPrice(tr);
            if (it.price !== undefined) $('.tier-note', tr).textContent = unitDef(p, it.unit).factor > 1 ? `= ${fmtNum(it.qty * unitDef(p, it.unit).factor)} ${p.unit}` : 'harga beli terakhir';
          });
          if (!tbody.children.length) addRow();
        }
        recalc();
      }

      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        // gabungkan baris dengan barang yang sama
        const map = new Map();
        $$('tr', tbody).forEach((tr) => {
          const pid = $('.pid', tr).value;
          const qty = num($('.qty', tr).value);
          const price = num($('.price', tr).value);
          if (!pid || qty <= 0) return;
          const pp = product(pid);
          const u = unitDef(pp, $('.unit', tr).value);
          const exp = !isSale && pp.trackExp && $('.exp', tr) ? $('.exp', tr).value : '';
          const key = pid + '|' + u.name + '|' + exp;
          const cur = map.get(key);
          let it;
          if (cur && cur.price === price) { cur.qty += qty; it = cur; }
          else { it = { productId: pid, qty, price, unit: u.name, factor: u.factor > 1 ? u.factor : undefined }; if (exp) it.exp = exp; map.set(cur ? key + uid() : key, it); }
          if (isSale && u.factor === 1 && $('.price', tr).dataset.auto === '1' && price < pp.sellPrice) it.listPrice = pp.sellPrice;
        });
        const items = [...map.values()];
        if (!items.length) return toast('Tambahkan minimal satu barang.', 'error');

        const wh = fd.warehouseId || startWh;
        if (!isSale) {
          const noExp = [...new Set(items.filter((i) => product(i.productId).trackExp && !i.exp).map((i) => product(i.productId).name))];
          if (noExp.length && !confirm(`Tanggal kedaluwarsa (ED) belum diisi untuk: ${noExp.join(', ')}.\n\nTetap simpan? Stoknya akan tercatat "belum ada ED".`)) return;
          const past = items.find((i) => i.exp && i.exp < fd.date);
          if (past && !confirm(`ED ${product(past.productId).name} (${fmtDate(past.exp)}) sudah lewat dari tanggal pembelian. Tetap simpan?`)) return;
        }
        if (isSale) {
          const problem = stockProblem(items, wh);
          if (problem) return toast(problem, 'error');
        }

        const sub = items.reduce((a, i) => a + i.qty * i.price, 0);
        const discount = Math.min(num(fd.discount), sub);
        const total = sub - discount;
        const credit = fd.payType === 'credit';
        const paidNow = credit ? Math.min(num(fd.dp), total) : total;
        if (credit && !fd.party.trim()) return toast(`Isi nama ${isSale ? 'pelanggan' : 'pemasok'} untuk transaksi tempo.`, 'error');
        if (credit && !fd.dueDate) return toast('Isi tanggal jatuh tempo.', 'error');
        if (isSale && credit && paidNow < total) {
          const c = creditCheck(fd.party.trim(), total - paidNow);
          if (c.problems.length) {
            if (state.settings.creditMode === 'block') return toast(c.problems[0] + ' Transaksi tempo ditolak.', 'error');
            if (!confirm(c.problems.join('\n') + '\n\nTetap simpan transaksi tempo ini?')) return;
          }
        }
        if (fd.phone) setPhone(fd.party, fd.phone);
        const inv = commitInvoice(kind, {
          date: fd.date, party: fd.party.trim(), items, discount, method: fd.method, credit, paidNow,
          dueDate: fd.dueDate, note: fd.note, warehouseId: wh, extra: ord ? { orderId: ord.id } : undefined,
        });
        const no = inv.no;
        save(); closeModal(); render();
        toast((isSale ? 'Penjualan ' : 'Pembelian ') + no + ' tersimpan' + (ord ? (orderStatus(ord) === 'done' ? ` — pesanan ${ord.no} selesai` : ` — sisa pesanan ${ord.no} masih ditunggu`) : ''));
        if (isSale) viewInvoice(kind, inv);
      };
    });
  }

  /** Pesan galat jika stok tidak cukup untuk daftar item {productId, qty}. */
  function stockProblem(items, wh) {
    const need = {};
    items.forEach((i) => (need[i.productId] = (need[i.productId] || 0) + bq(i)));
    for (const pid in need) {
      const p = product(pid);
      if (!p) return 'Barang tidak ditemukan.';
      const have = stockAt(p, wh);
      if (need[pid] > have) return `Stok "${p.name}" tidak cukup${wh && multiWh() ? ' di ' + whName(wh) : ''} (tersisa ${fmtNum(have)}).`;
    }
    return '';
  }

  /**
   * Simpan faktur penjualan/pembelian: nomor, stok, HPP/harga rata-rata, mutasi, dan pembayaran.
   * Dipakai form faktur dan kasir (POS). Validasi dilakukan pemanggil.
   */
  function commitInvoice(kind, o) {
    const isSale = kind === 'sale';
    state.counters[kind] = (state.counters[kind] || 0) + 1;
    const no = (isSale ? 'INV-' : 'PO-') + o.date.slice(0, 7).replace('-', '') + '-' + pad(state.counters[kind]);
    const party = (o.party || '').trim();
    const wh = o.warehouseId || defaultWh();
    const items = o.items.map((i) => {
      const p = product(i.productId);
      const f = fac(i);
      const item = { productId: p.id, name: p.name, unit: f > 1 ? i.unit : p.unit, qty: i.qty, price: i.price };
      if (f > 1) item.factor = f;
      if (!isSale && i.exp) item.exp = i.exp;
      if (isSale && i.listPrice > i.price) item.listPrice = i.listPrice;
      if (isSale && i.promoDisc) Object.assign(item, { promoDisc: i.promoDisc, promo: i.promo, promoId: i.promoId });
      const base = bq(i);
      const inUnit = f > 1 ? ` (${fmtNum(i.qty)} ${i.unit})` : '';
      if (isSale) {
        item.cost = round2(p.buyPrice * f); // HPP per satuan yang dijual, saat transaksi
        changeStock(p, wh, -base);
        addMovement(p.id, 'out', base, o.date, no, (o.extra && o.extra.pos ? 'Penjualan kasir' : 'Penjualan') + (party ? ' ke ' + party : '') + inUnit, wh);
      } else {
        // Harga pokok rata-rata tertimbang (average cost) per satuan dasar
        const have = Math.max(p.stock, 0);
        p.buyPrice = have + base > 0 ? (have * p.buyPrice + i.qty * i.price) / (have + base) : i.price / f;
        changeStock(p, wh, base);
        addMovement(p.id, 'in', base, o.date, no, 'Pembelian' + (party ? ' dari ' + party : '') + inUnit, wh);
      }
      return item;
    });
    const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
    const discount = Math.min(o.discount || 0, subtotal);
    const total = round2(subtotal - discount);
    const paidNow = o.credit ? Math.min(o.paidNow || 0, total) : total;
    const now = new Date();
    const inv = Object.assign({
      id: uid(), no, date: o.date, time: pad(now.getHours(), 2) + ':' + pad(now.getMinutes(), 2), party, items, subtotal, discount, total,
      method: o.credit ? 'Tempo' : o.method, dueDate: o.credit && paidNow < total ? o.dueDate : '', note: o.note || '', payments: [], warehouseId: wh, by: who(),
    }, o.extra || {});
    const sh = isSale && o.date === today() && state.shifts.find((x) => !x.closeAt && x.by === who());
    if (sh) inv.shiftId = sh.id;
    (isSale ? state.sales : state.purchases).push(inv);
    if (!isSale) items.forEach((i) => { if (i.exp) state.batches.push({ id: uid(), productId: i.productId, warehouseId: wh, exp: i.exp, qty: bq(i), date: o.date, ref: inv.id, src: 'purchase' }); });
    if (paidNow > 0) {
      const label = paidNow < total ? 'Uang muka ' : (isSale ? 'Penjualan ' : 'Pembelian ');
      recordPayment(kind, inv, { date: o.date, amount: paidNow, method: o.method, note: label + no + (party ? ' — ' + party : '') });
    }
    return inv;
  }

  function viewInvoice(kind, inv) {
    const isSale = kind === 'sale';
    const s = state.settings;
    openModal((isSale ? 'Faktur ' : 'Pembelian ') + inv.no, `
      <div class="print-area">
        <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap">
          <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
            <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}${s.phone ? '<br>' + esc(s.phone) : ''}</span></div></div>
          <div style="text-align:right"><strong>${isSale ? 'FAKTUR PENJUALAN' : 'BUKTI PEMBELIAN'}</strong><br>${esc(inv.no)}<br>${fmtDate(inv.date)}</div>
        </div>
        <p>${isSale ? 'Kepada' : 'Pemasok'}: <strong>${esc(inv.party) || 'Umum'}</strong>${inv.orderId && state.orders.find((x) => x.id === inv.orderId) ? ` · Pesanan <a href="#" class="no-print" id="ordLink">${esc(state.orders.find((x) => x.id === inv.orderId).no)}</a>` : ''}${multiWh() ? `<span class="muted no-print"> · ${isSale ? 'dari' : 'ke'} ${esc(whName(inv.warehouseId))}</span>` : ''}</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Barang</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead>
          <tbody>${inv.items.map((i) => `<tr><td>${esc(i.name)}${i.exp ? `<div class="muted" style="font-size:12px">ED ${fmtDate(i.exp)}</div>` : ''}${i.promoDisc ? `<div class="muted" style="font-size:12px">🏷 ${esc(i.promo)} −${rupiah(i.promoDisc)}</div>` : ''}</td><td class="num">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="num">${rupiah(i.price)}</td><td class="num">${rupiah(i.qty * i.price)}</td></tr>`).join('')}</tbody>
        </table></div>
        <div class="totals">
          <div><span>Subtotal</span><span>${rupiah(inv.subtotal)}</span></div>
          ${(inv.promos || []).map((x) => `<div><span>🏷 Promo ${esc(x.name)}</span><span>− ${rupiah(x.amount)}</span></div>`).join('')}
          ${manualDisc(inv) ? `<div><span>Diskon</span><span>− ${rupiah(manualDisc(inv))}</span></div>` : ''}
          ${inv.pointsDisc ? `<div><span>👑 Tukar ${fmtNum(inv.pointsUsed)} poin</span><span>− ${rupiah(inv.pointsDisc)}</span></div>` : ''}
          <div class="grand"><span>Total</span><span>${rupiah(inv.total)}</span></div>
          ${inv.returned ? `<div><span>Retur (${returnsOf(inv).map((r) => esc(r.no)).join(', ')})</span><span>− ${rupiah(inv.returned)}</span></div>` : ''}
          <div><span>Sudah dibayar${paidOf(inv) !== inv.payments.filter((p) => p.amount > 0).reduce((a, p) => a + p.amount, 0) ? ' (bersih)' : ''}</span><span>${rupiah(paidOf(inv))}</span></div>
          ${remainingOf(inv) > 0 ? `<div><strong>Sisa tagihan</strong><strong class="text-red">${rupiah(remainingOf(inv))}</strong></div>` : '<div><span>Status</span><span class="badge badge-green">LUNAS</span></div>'}
          ${inv.dueDate && remainingOf(inv) > 0 ? `<div><span>Jatuh tempo</span><span>${fmtDate(inv.dueDate)}</span></div>` : ''}
        </div>
        ${inv.note ? `<p class="muted">Catatan: ${esc(inv.note)}</p>` : ''}
        ${inv.by ? `<p class="muted no-print" style="font-size:12px">Dicatat oleh ${esc(inv.by)}${inv.time ? ' · ' + inv.time : ''}</p>` : ''}
        ${isSale ? '<p style="text-align:center" class="muted">Terima kasih atas pembelian Anda!</p>' : ''}
      </div>
      ${paymentSection(inv, kind)}
      <div class="form-actions no-print"><button class="btn" data-close>Tutup</button>${returnableLines(inv).length ? '<button class="btn" id="returnBtn">↩ Retur</button>' : ''}${isSale ? '<button class="btn" id="receiptBtn">🧾 Cetak Struk</button>' : canPage('produk') ? '<button class="btn" id="labelInvBtn" title="Cetak label harga untuk barang yang baru datang">🏷 Label</button>' : ''}<button class="btn btn-primary" id="printBtn">🖨 Cetak Faktur</button></div>`,
    (root) => {
      $('#printBtn', root).onclick = () => printHTML($('.print-area', root).outerHTML);
      if ($('#receiptBtn', root)) $('#receiptBtn', root).onclick = () => printReceipt(receiptHTML(inv, true));
      if ($('#returnBtn', root)) $('#returnBtn', root).onclick = () => returnForm(kind, inv);
      if ($('#ordLink', root)) $('#ordLink', root).onclick = (e) => { e.preventDefault(); viewOrder(state.orders.find((x) => x.id === inv.orderId)); };
      if ($('#labelInvBtn', root)) $('#labelInvBtn', root).onclick = () => labelModal(inv.items.filter((i) => product(i.productId)).map((i) => ({ productId: i.productId, qty: bq(i) })));
      bindPaymentSection(root, kind, inv, () => viewInvoice(kind, inv));
    });
  }

  /** Riwayat pembayaran + tombol bayar, dipakai di detail faktur & catatan piutang/utang. */
  function paymentSection(d, src) {
    const rem = remainingOf(d);
    const canWa = rem > 0 && kindOfSrc(src, d) === 'receivable';
    return `<div class="card mt no-print" style="background:#f9fafb">
      <div class="toolbar"><h3 style="margin:0">Riwayat Pembayaran</h3><span class="spacer"></span>
        ${rem > 0 ? `<label style="margin:0">Jatuh tempo</label><input type="date" id="dueEdit" value="${esc(d.dueDate || '')}">
        ${canWa ? '<button class="btn btn-sm" id="letterBtn">🖨 Surat Tagihan</button><button class="btn btn-sm btn-wa" id="waBtn">📱 Ingatkan via WA</button>' : ''}
        <button class="btn btn-primary btn-sm" id="payBtn">+ Catat Pembayaran</button>` : ''}
      </div>
      ${canWa && lastReminder(d) ? `<div class="muted" style="font-size:12px;margin:-8px 0 10px">Sudah diingatkan ${d.reminders.length}× · terakhir ${fmtDate(lastReminder(d))}</div>` : ''}
      ${d.payments.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Tanggal</th><th>Metode</th><th>Keterangan</th><th class="num">Jumlah</th><th></th></tr></thead>
        <tbody>${d.payments.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.method) || '-'}</td><td>${esc(p.note)}</td>
          <td class="num">${rupiah(p.amount)}</td><td class="actions">${p.returnId ? '<span class="muted" title="Dihapus lewat menu Retur">retur</span>' : `<button class="btn btn-sm" data-delpay="${p.id}">Hapus</button>`}</td></tr>`).join('')}</tbody>
      </table></div>` : '<div class="empty">Belum ada pembayaran.</div>'}
    </div>`;
  }

  function bindPaymentSection(root, src, d, refresh) {
    const payBtn = $('#payBtn', root);
    const waBtn = $('#waBtn', root);
    if (waBtn) waBtn.onclick = () => reminderModal(d.party, [d], refresh);
    const letterBtn = $('#letterBtn', root);
    if (letterBtn) letterBtn.onclick = () => letterModal(d.party, [d.id]);
    if (payBtn) payBtn.onclick = () => payForm(src, d, refresh);
    const due = $('#dueEdit', root);
    if (due) due.onchange = () => { d.dueDate = due.value; save(); toast('Jatuh tempo diperbarui'); };
    $$('[data-delpay]', root).forEach((b) => (b.onclick = () => {
      if (!allowDel(`Hapus pembayaran ${rupiah((d.payments.find((x) => x.id === b.dataset.delpay) || {}).amount)} atas ${d.no}? Transaksi kas terkait juga dihapus.`)) return;
      deletePayment(d, b.dataset.delpay);
      save(); render(); refresh(); toast('Pembayaran dihapus');
    }));
  }

  function payForm(src, d, after) {
    const kind = kindOfSrc(src, d);
    const rem = remainingOf(d);
    openModal(`${kind === 'receivable' ? 'Terima Pembayaran Piutang' : 'Bayar Utang'} — ${d.no}`, `
      <form id="pf" class="form-grid">
        <div class="full muted">${kind === 'receivable' ? 'Dari' : 'Kepada'}: <strong>${esc(d.party)}</strong> · Total ${rupiah(d.total)} · Sisa <strong class="text-red">${rupiah(rem)}</strong></div>
        <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
        <div><label>Metode</label><select name="method">${METHOD_OPTIONS}</select></div>
        <div class="full"><label>Jumlah (Rp)</label><input name="amount" type="number" min="1" step="any" max="${rem}" value="${rem}" required></div>
        <div class="full"><label>Keterangan</label><input name="note" placeholder="opsional"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan Pembayaran</button></div>
      </form>`, (root) => {
      $('#pf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const amount = round2(num(fd.amount));
        if (amount <= 0 || amount > rem + 0.001) return toast('Jumlah melebihi sisa tagihan.', 'error');
        recordPayment(src, d, { date: fd.date, amount, method: fd.method, note: fd.note.trim() });
        save(); render();
        toast(remainingOf(d) <= 0 ? d.no + ' LUNAS' : 'Pembayaran tercatat');
        if (after) after(); else closeModal();
      };
    });
  }

  function deleteInvoice(kind, inv) {
    const isSale = kind === 'sale';
    const wh = inv.warehouseId || defaultWh();
    if (returnsOf(inv).length) return toast(`Hapus dulu retur atas ${inv.no} (${returnsOf(inv).map((r) => r.no).join(', ')}).`, 'error');
    if (!isSale) {
      for (const i of inv.items) {
        const p = product(i.productId);
        if (p && stockAt(p, wh) < bq(i)) return toast(`Tidak bisa dihapus: stok "${p.name}" di ${whName(wh)} sudah terpakai atau dipindahkan.`, 'error');
      }
    }
    if (!allowDel(`Hapus ${inv.no}? Stok dan kas akan dikembalikan.`)) return;
    inv.items.forEach((i) => {
      const p = product(i.productId);
      if (p) changeStock(p, wh, isSale ? bq(i) : -bq(i));
    });
    state.movements = state.movements.filter((m) => m.ref !== inv.no);
    state.transactions = state.transactions.filter((t) => t.ref !== inv.id);
    state.pointLog = state.pointLog.filter((l) => l.ref !== inv.id);
    state.batches = state.batches.filter((b) => b.ref !== inv.id);
    if (isSale) state.sales = state.sales.filter((s) => s.id !== inv.id);
    else state.purchases = state.purchases.filter((s) => s.id !== inv.id);
    save(); render(); toast(inv.no + ' dihapus');
  }

  // =========================================================
  // RETUR PENJUALAN & PEMBELIAN
  // =========================================================
  // Retur selalu merujuk ke faktur. Nilainya (setelah diskon faktur, proporsional) lebih dulu memotong
  // sisa tagihan faktur (inv.returned); kelebihannya dikembalikan sebagai uang — dicatat sebagai
  // pembayaran negatif pada faktur + transaksi kas (kategori Retur Penjualan/Pembelian, di luar laba rugi).
  const returnsOf = (inv) => state.returns.filter((r) => r.invoiceId === inv.id);
  const invoiceOf = (r) => (r.kind === 'sale' ? state.sales : state.purchases).find((x) => x.id === r.invoiceId);
  const returnedQty = (inv, line) => round2(returnsOf(inv).reduce((a, r) => a + r.items.filter((i) => i.line === line).reduce((b, i) => b + i.qty, 0), 0));
  const returnableLines = (inv) => inv.items.map((it, line) => ({ it, line, left: round2(it.qty - returnedQty(inv, line)) })).filter((x) => x.left > 0);
  const discFactor = (inv) => (inv.subtotal > 0 ? inv.total / inv.subtotal : 1);
  /** Laba kotor faktur setelah retur. */
  function invoiceProfit(s) {
    let profit = s.total - s.items.reduce((a, i) => a + i.cost * i.qty, 0);
    returnsOf(s).forEach((r) => { profit -= r.total - (r.restock ? r.items.reduce((a, i) => a + i.cost * i.qty, 0) : 0); });
    return profit;
  }
  /** Perkiraan penyelesaian: potong tagihan dulu, sisanya uang kembali. */
  function returnSettlement(inv, total) {
    const cut = Math.min(total, remainingOf(inv));
    return { cut: round2(cut), refund: round2(total - cut) };
  }

  function createReturn(kind, inv, o) {
    const isSale = kind === 'sale';
    const key = isSale ? 'retSale' : 'retPurchase';
    state.counters[key] = (state.counters[key] || 0) + 1;
    const no = (isSale ? 'RJ-' : 'RB-') + o.date.slice(0, 7).replace('-', '') + '-' + pad(state.counters[key]);
    const f = discFactor(inv);
    const wh = o.warehouseId || inv.warehouseId || defaultWh();
    const restock = isSale ? !!o.restock : true;
    const items = o.items.map(({ line, qty }) => {
      const it = inv.items[line];
      const net = round2(netUnitPrice(inv, it));
      return Object.assign({ line, productId: it.productId, name: it.name, unit: it.unit, qty, price: net, cost: isSale ? it.cost : net }, fac(it) > 1 ? { factor: fac(it) } : {});
    });
    const total = round2(Math.min(items.reduce((a, i) => a + i.qty * i.price, 0), inv.total - (inv.returned || 0)));
    const { cut, refund } = returnSettlement(inv, total);
    const r = { id: uid(), no, kind, invoiceId: inv.id, invoiceNo: inv.no, party: inv.party, date: o.date, warehouseId: wh, restock, items, total, cut, refund, method: refund > 0 ? o.method : '', reason: o.reason || '', by: who() };
    items.forEach((i) => {
      const p = product(i.productId);
      if (!p) return;
      const base = bq(i);
      const inUnit = fac(i) > 1 ? ` (${fmtNum(i.qty)} ${i.unit})` : '';
      if (isSale && restock) {
        const have = Math.max(p.stock, 0);
        p.buyPrice = have + base > 0 ? (have * p.buyPrice + i.qty * i.cost) / (have + base) : i.cost / fac(i);
        changeStock(p, wh, base);
        addMovement(p.id, 'ret-in', base, o.date, no, 'Retur dari ' + (inv.party || 'pelanggan') + ' · ' + inv.no + inUnit, wh);
      } else if (!isSale) {
        // keluarkan barang dengan harga belinya; harga rata-rata sisa stok disesuaikan
        const left = p.stock - base;
        if (left > 0) p.buyPrice = Math.max(0, (p.stock * p.buyPrice - i.qty * i.price) / left);
        changeStock(p, wh, -base);
        addMovement(p.id, 'ret-out', base, o.date, no, 'Retur ke ' + (inv.party || 'pemasok') + ' · ' + inv.no + inUnit, wh);
      }
    });
    inv.returned = round2((inv.returned || 0) + total);
    if (refund > 0) {
      const note = (isSale ? 'Uang retur ke ' : 'Uang retur dari ') + (inv.party || (isSale ? 'pelanggan' : 'pemasok')) + ' · ' + no;
      const tx = addTransaction({ date: o.date, type: isSale ? 'expense' : 'income', category: isSale ? CAT_SALE_RET : CAT_PURCH_RET, amount: refund, method: o.method, note, ref: inv.id });
      inv.payments.push({ id: uid(), date: o.date, amount: -refund, method: o.method, note, txId: tx.id, returnId: r.id });
    }
    if (isSale) reversePointsForReturn(inv, r);
    state.returns.push(r);
    return r;
  }

  function deleteReturn(r) {
    const inv = invoiceOf(r);
    if (r.kind === 'sale' && r.restock) {
      for (const i of r.items) {
        const p = product(i.productId);
        if (p && stockAt(p, r.warehouseId) < bq(i)) return toast(`Tidak bisa dibatalkan: stok "${p.name}" hasil retur di ${whName(r.warehouseId)} sudah terpakai.`, 'error');
      }
    }
    if (!allowDel(`Batalkan ${r.no}? Stok${r.refund ? ', uang retur' : ''} dan sisa tagihan ${r.invoiceNo} dikembalikan seperti semula.`)) return;
    state.pointLog = state.pointLog.filter((l) => l.retId !== r.id);
    r.items.forEach((i) => {
      const p = product(i.productId);
      if (!p) return;
      if (r.kind === 'purchase') changeStock(p, r.warehouseId, bq(i));
      else if (r.restock) changeStock(p, r.warehouseId, -bq(i));
    });
    state.movements = state.movements.filter((m) => m.ref !== r.no);
    if (inv) {
      inv.returned = round2((inv.returned || 0) - r.total);
      if (inv.returned <= 0) delete inv.returned;
      const pay = inv.payments.find((p) => p.returnId === r.id);
      if (pay) deletePayment(inv, pay.id);
    }
    state.returns = state.returns.filter((x) => x.id !== r.id);
    save(); render(); toast(r.no + ' dibatalkan');
  }

  function renderReturns(el) {
    const m = monthKey(today());
    const sum = (kind) => state.returns.filter((r) => r.kind === kind && monthKey(r.date) === m);
    const card = (label, list) => `<div class="card"><div class="stat-label">${label}</div><div class="stat-value">${rupiah(list.reduce((a, r) => a + r.total, 0))}</div><div class="stat-sub">${list.length} retur bulan ini</div></div>`;
    el.innerHTML = `
      <div class="toolbar"><span class="muted">Barang kembali dari pelanggan atau dikembalikan ke pemasok. Stok, tagihan, dan kas disesuaikan otomatis.</span><span class="spacer"></span>
        ${canPage('pembelian') ? '<button class="btn" id="addP">↩ Retur Pembelian</button>' : ''}
        <button class="btn btn-primary" id="addS">↩ Retur Penjualan</button></div>
      <div class="grid grid-4">${card('Retur Penjualan', sum('sale'))}${card('Retur Pembelian', sum('purchase'))}</div>
      <div class="toolbar mt">
        <select id="kf"><option value="">Semua retur</option><option value="sale">Retur penjualan</option><option value="purchase">Retur pembelian</option></select>
        <input type="search" id="q" placeholder="Cari retur, faktur, nama, barang…" style="min-width:240px">
        <input type="date" id="from"><span class="muted">s/d</span><input type="date" id="to">
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>No. Retur</th><th>Tanggal</th><th>Faktur / Pihak</th><th>Barang</th><th class="num">Nilai</th><th>Penyelesaian</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const draw = () => {
      const kf = $('#kf').value, q = $('#q').value.toLowerCase(), from = $('#from').value, to = $('#to').value;
      const list = state.returns.filter((r) => (!kf || r.kind === kf) &&
        (!q || [r.no, r.invoiceNo, r.party, r.reason, ...r.items.map((i) => i.name)].some((x) => (x || '').toLowerCase().includes(q))) &&
        (!from || r.date >= from) && (!to || r.date <= to)
      ).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
      $('#rows').innerHTML = list.length ? list.map((r) => `<tr>
        <td><strong>${esc(r.no)}</strong><div><span class="badge ${r.kind === 'sale' ? 'badge-blue' : 'badge-yellow'}">${r.kind === 'sale' ? 'Penjualan' : 'Pembelian'}</span></div></td><td>${fmtDate(r.date)}</td>
        <td>${esc(r.invoiceNo)}<div class="muted" style="font-size:12px">${esc(r.party) || 'Umum'}</div></td>
        <td style="white-space:normal;min-width:180px;font-size:12px">${r.items.map((i) => `${esc(i.name)} ×${fmtNum(i.qty)}`).join(', ')}${r.reason ? `<div class="muted">${esc(r.reason)}</div>` : ''}${r.kind === 'sale' && !r.restock ? '<div class="text-red">rusak, tidak masuk stok</div>' : ''}</td>
        <td class="num">${rupiah(r.total)}</td>
        <td style="font-size:12px;white-space:normal;min-width:150px">${r.cut ? `Potong tagihan ${rupiah(r.cut)}<br>` : ''}${r.refund ? `Uang kembali ${rupiah(r.refund)} <span class="muted">(${esc(r.method)})</span>` : ''}</td>
        <td class="actions"><button class="btn btn-sm" data-view="${r.id}">Lihat</button><button class="btn btn-sm" data-del="${r.id}">Hapus</button></td>
      </tr>`).join('') : '<tr><td colspan="7" class="empty">Belum ada retur. Retur dibuat dari faktur penjualan/pembelian (tombol ↩ Retur) atau tombol di atas.</td></tr>';
    };
    draw();
    ['kf', 'q', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addS').onclick = () => returnForm('sale');
    if ($('#addP')) $('#addP').onclick = () => returnForm('purchase');
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const r = state.returns.find((x) => x.id === (b.dataset.view || b.dataset.del));
      if (b.dataset.view) viewReturn(r);
      if (b.dataset.del) deleteReturn(r);
    };
  }

  /** Form retur. Tanpa `inv`, pengguna memilih faktur dulu (ketik/scan nomor faktur atau struk). */
  function returnForm(kind, inv) {
    const isSale = kind === 'sale';
    const list = (isSale ? state.sales : state.purchases).filter((x) => returnableLines(x).length).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
    if (!inv && !list.length) return toast(`Belum ada faktur ${isSale ? 'penjualan' : 'pembelian'} yang bisa diretur.`, 'error');
    openModal(isSale ? 'Retur Penjualan (barang kembali dari pelanggan)' : 'Retur Pembelian (barang dikembalikan ke pemasok)', `
      <form id="rf">
        <div class="form-grid">
          <div><label>No. faktur ${isSale ? '/ struk' : ''}</label><input name="inv" list="rinvs" placeholder="Ketik atau scan nomor…" value="${inv ? esc(inv.no) : ''}" autocomplete="off" required>
            <datalist id="rinvs">${list.slice(0, 300).map((x) => `<option value="${esc(x.no)}">${fmtDate(x.date)} · ${esc(x.party || 'Umum')} · ${rupiah(x.total)}</option>`).join('')}</datalist></div>
          <div><label>Tanggal retur</label><input name="date" type="date" value="${today()}" required></div>
        </div>
        <div id="rbody" class="mt"></div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary" id="rsave" disabled>↩ Simpan Retur</button></div>
      </form>`, (root) => {
      const body = $('#rbody', root);
      const invInput = $('[name=inv]', root);
      let cur = null;
      const recalc = () => {
        if (!cur) return;
        const f = discFactor(cur);
        let total = 0;
        $$('.rqty', body).forEach((inp) => {
          const it = cur.items[+inp.dataset.line];
          const v = round2(num(inp.value) * round2(netUnitPrice(cur, it)));
          total += v;
          $('.rval', inp.closest('tr')).textContent = v ? rupiah(v) : '-';
          inp.classList.toggle('text-red', num(inp.value) > +inp.max);
        });
        total = round2(total);
        const st = returnSettlement(cur, total);
        $('#rsum', body).innerHTML = total ? `
          <div><span>Nilai retur${f < 1 ? ' <span class="muted">(setelah diskon/promo)</span>' : ''}</span><strong>${rupiah(total)}</strong></div>
          ${st.cut ? `<div><span>Memotong sisa tagihan ${esc(cur.no)}</span><span>${rupiah(st.cut)}</span></div>` : ''}
          ${st.refund ? `<div><span>${isSale ? 'Uang dikembalikan ke pelanggan' : 'Uang dikembalikan pemasok'}</span><strong class="${isSale ? 'text-red' : 'text-green'}">${rupiah(st.refund)}</strong></div>` : ''}` : '<div class="muted">Isi jumlah barang yang diretur.</div>';
        $('#rmethod', body).hidden = !st.refund;
        $('#rsave', root).disabled = !total;
      };
      const load = () => {
        const v = invInput.value.trim().toLowerCase();
        cur = (isSale ? state.sales : state.purchases).find((x) => x.no.toLowerCase() === v) || null;
        $('#rsave', root).disabled = true;
        if (!cur) { body.innerHTML = v ? '<div class="empty">Faktur tidak ditemukan.</div>' : ''; return; }
        const lines = returnableLines(cur);
        if (!lines.length) { body.innerHTML = '<div class="empty">Semua barang di faktur ini sudah diretur.</div>'; return; }
        body.innerHTML = `
          <div class="muted">${isSale ? 'Pelanggan' : 'Pemasok'}: <strong>${esc(cur.party || 'Umum')}</strong> · ${fmtDate(cur.date)} · Total ${rupiah(cur.total)} · Sisa tagihan ${rupiah(remainingOf(cur))}</div>
          <div class="table-wrap mt"><table class="items-table">
            <thead><tr><th>Barang</th><th class="num">${isSale ? 'Terjual' : 'Dibeli'}</th><th class="num">Sudah retur</th><th class="num">Harga</th><th class="num">Jumlah retur</th><th class="num">Nilai</th></tr></thead>
            <tbody>${cur.items.map((it, line) => {
              const left = round2(it.qty - returnedQty(cur, line));
              const cap = isSale ? left : Math.min(left, (() => { const p = product(it.productId); return p ? Math.floor(stockAt(p, cur.warehouseId) / fac(it) * 100) / 100 : 0; })());
              return `<tr${left ? '' : ' class="muted"'}><td>${esc(it.name)}</td><td class="num">${fmtNum(it.qty)} ${esc(it.unit)}</td><td class="num">${fmtNum(round2(it.qty - left)) || '-'}</td><td class="num">${rupiah(it.price)}</td>
                <td class="num">${left ? `<input class="rqty" data-line="${line}" type="number" min="0" max="${cap}" step="any" placeholder="0" style="width:80px">${!isSale && cap < left ? `<div class="muted" style="font-size:11px">stok ${fmtNum(cap)}</div>` : ''}` : 'habis'}</td><td class="num rval">-</td></tr>`;
            }).join('')}</tbody>
          </table></div>
          <div class="toolbar mt"><button type="button" class="btn btn-sm" id="rall">Retur semua</button></div>
          <div class="form-grid mt">
            ${isSale ? `<div class="full"><label class="check"><input type="checkbox" name="restock" checked> Barang dalam kondisi baik — kembalikan ke stok</label>
              <div class="muted" style="font-size:12px">Hapus centang untuk barang rusak/kedaluwarsa: stok tidak bertambah dan nilainya menjadi kerugian (HPP tetap).</div></div>` : ''}
            ${whSelect('warehouseId', cur.warehouseId, isSale ? 'Masuk ke gudang' : 'Diambil dari gudang', isSale ? '' : 'disabled')}
            <div class="${multiWh() ? '' : 'full'}"><label>Alasan retur</label><input name="reason" placeholder="mis. Rusak, salah kirim, kedaluwarsa"></div>
          </div>
          <div class="totals mt" id="rsum"></div>
          <div id="rmethod" class="form-grid mt" hidden><div><label>${isSale ? 'Uang dikembalikan lewat' : 'Uang diterima lewat'}</label><select name="method">${METHOD_OPTIONS}</select></div></div>`;
        $('#rall', body).onclick = () => { $$('.rqty', body).forEach((i) => (i.value = i.max)); recalc(); };
        body.addEventListener('input', recalc);
        recalc();
      };
      invInput.addEventListener('input', load);
      invInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); load(); const q = $('.rqty', body); if (q) q.focus(); } });
      load();
      (cur ? $('.rqty', body) : invInput)?.focus();
      $('#rf', root).onsubmit = (e) => {
        e.preventDefault();
        if (!cur) return toast('Pilih faktur yang diretur.', 'error');
        const fd = Object.fromEntries(new FormData(e.target));
        const items = [];
        for (const inp of $$('.rqty', body)) {
          const qty = round2(num(inp.value));
          if (qty <= 0) continue;
          const line = +inp.dataset.line, it = cur.items[line];
          const left = round2(it.qty - returnedQty(cur, line));
          if (qty > left) return toast(`Retur "${it.name}" maksimal ${fmtNum(left)} ${it.unit}.`, 'error');
          if (!isSale) {
            const p = product(it.productId);
            const wh = cur.warehouseId;
            if (!p) return toast(`Barang "${it.name}" sudah dihapus.`, 'error');
            if (qty * fac(it) > stockAt(p, wh)) return toast(`Stok "${p.name}" di ${whName(wh)} hanya ${fmtNum(stockAt(p, wh))} ${p.unit}.`, 'error');
            if (wh === posWh() && qty * fac(it) > stockAt(p, wh) - heldQty(p.id, wh)) return toast(`Sebagian stok "${p.name}" sedang dipesan transaksi kasir yang ditahan.`, 'error');
          } else if (!product(it.productId) && fd.restock) return toast(`Barang "${it.name}" sudah dihapus; hapus centang "kembalikan ke stok".`, 'error');
          items.push({ line, qty });
        }
        if (!items.length) return toast('Isi jumlah barang yang diretur.', 'error');
        if (fd.date < cur.date) return toast('Tanggal retur tidak boleh sebelum tanggal faktur.', 'error');
        const r = createReturn(kind, cur, { date: fd.date, items, restock: !!fd.restock, warehouseId: isSale ? (fd.warehouseId || cur.warehouseId) : cur.warehouseId, reason: (fd.reason || '').trim(), method: fd.method || 'Tunai' });
        save(); closeModal(); render(); toast('Retur ' + r.no + ' tersimpan');
        viewReturn(r);
      };
    }, true);
  }

  /** Detail + cetak nota retur. */
  function viewReturn(r) {
    const s = state.settings;
    const isSale = r.kind === 'sale';
    openModal('Retur ' + r.no, `
      <div class="print-area">
        <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center">
          <div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${s.logo}" alt="" class="inv-logo">` : ''}
            <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}${s.phone ? '<br>' + esc(s.phone) : ''}</span></div></div>
          <div style="text-align:right"><strong>NOTA RETUR ${isSale ? 'PENJUALAN' : 'PEMBELIAN'}</strong><br>${esc(r.no)}<br>${fmtDate(r.date)}</div>
        </div>
        <p>${isSale ? 'Pelanggan' : 'Pemasok'}: <strong>${esc(r.party) || 'Umum'}</strong> · Faktur asal: <strong>${esc(r.invoiceNo)}</strong>${multiWh() ? `<span class="muted no-print"> · ${isSale ? 'masuk ke' : 'dari'} ${esc(whName(r.warehouseId))}</span>` : ''}</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Barang</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead>
          <tbody>${r.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="num">${rupiah(i.price)}</td><td class="num">${rupiah(i.qty * i.price)}</td></tr>`).join('')}</tbody>
        </table></div>
        <div class="totals">
          <div class="grand"><span>Nilai Retur</span><span>${rupiah(r.total)}</span></div>
          ${r.cut ? `<div><span>Memotong tagihan ${esc(r.invoiceNo)}</span><span>${rupiah(r.cut)}</span></div>` : ''}
          ${r.refund ? `<div><span>Uang dikembalikan (${esc(r.method)})</span><span>${rupiah(r.refund)}</span></div>` : ''}
        </div>
        ${r.reason ? `<p>Alasan: ${esc(r.reason)}</p>` : ''}
        ${isSale && !r.restock ? '<p class="muted">Barang rusak — tidak dikembalikan ke stok.</p>' : ''}
        <div class="sign-row" style="grid-template-columns:1fr 1fr">${[isSale ? 'Pelanggan' : 'Pemasok', 'Petugas'].map((l) => `<div><div>${l}</div><div style="height:56px"></div><div>(____________________)</div></div>`).join('')}</div>
      </div>
      <div class="form-actions no-print"><button class="btn" data-close>Tutup</button>${invoiceOf(r) ? '<button class="btn" id="invBtn">Lihat Faktur</button>' : ''}<button class="btn btn-primary" id="printBtn">🖨 Cetak Nota Retur</button></div>`,
    (root) => {
      $('#printBtn', root).onclick = () => printHTML($('.print-area', root).outerHTML);
      if ($('#invBtn', root)) $('#invBtn', root).onclick = () => viewInvoice(r.kind, invoiceOf(r));
    });
  }

  // =========================================================
  // KEUANGAN
  // =========================================================
  function txTable(list, withActions) {
    if (!list.length) return '<div class="empty">Belum ada transaksi.</div>';
    return `<div class="table-wrap"><table>
      <thead><tr><th>Tanggal</th><th>Kategori</th><th>Keterangan</th><th class="num">Masuk</th><th class="num">Keluar</th>${withActions ? '<th></th>' : ''}</tr></thead>
      <tbody>${list.map((t) => `<tr>
        <td>${fmtDate(t.date)}</td><td><span class="badge ${t.type === 'income' ? 'badge-green' : 'badge-red'}">${esc(t.category)}</span></td>
        <td>${esc(t.note)}</td>
        <td class="num text-green">${t.type === 'income' ? rupiah(t.amount) : ''}</td>
        <td class="num text-red">${t.type === 'expense' ? rupiah(t.amount) : ''}</td>
        ${withActions ? `<td class="actions">${t.ref ? '<span class="muted" title="Otomatis dari faktur">otomatis</span>' : `<button class="btn btn-sm" data-edit="${t.id}">Edit</button><button class="btn btn-sm" data-del="${t.id}">Hapus</button>`}</td>` : ''}
      </tr>`).join('')}</tbody></table></div>`;
  }

  function renderFinance(el) {
    const s = state.settings;
    const allCats = [...new Set([...s.incomeCategories, ...s.expenseCategories, ...state.transactions.map((t) => t.category)])];
    const m = monthKey(today());
    el.innerHTML = `
      <div class="grid grid-4" id="summary"></div>
      <div class="toolbar mt">
        <select id="tf"><option value="">Semua</option><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></select>
        <select id="cf"><option value="">Semua kategori</option>${allCats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        <input type="date" id="from" value="${m}-01"><span class="muted">s/d</span><input type="date" id="to">
        <input type="search" id="q" placeholder="Cari keterangan...">
        <span class="spacer"></span>
        <button class="btn" id="exportBtn">⬇ Export CSV</button>
        <button class="btn btn-primary" data-new="income">+ Pemasukan</button>
        <button class="btn btn-danger" data-new="expense">− Pengeluaran</button>
      </div>
      <div id="list"></div>`;
    const filtered = () => {
      const tf = $('#tf').value, cf = $('#cf').value, from = $('#from').value, to = $('#to').value, q = $('#q').value.toLowerCase();
      return state.transactions.filter((t) =>
        (!tf || t.type === tf) && (!cf || t.category === cf) &&
        (!from || t.date >= from) && (!to || t.date <= to) &&
        (!q || (t.note || '').toLowerCase().includes(q))
      ).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    };
    const draw = () => {
      const list = filtered();
      const inc = list.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
      const exp = list.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
      $('#summary').innerHTML = `
        <div class="card"><div class="stat-label">Saldo Kas (keseluruhan)</div><div class="stat-value">${rupiah(balance())}</div></div>
        <div class="card"><div class="stat-label">Pemasukan (filter)</div><div class="stat-value text-green">${rupiah(inc)}</div></div>
        <div class="card"><div class="stat-label">Pengeluaran (filter)</div><div class="stat-value text-red">${rupiah(exp)}</div></div>
        <div class="card"><div class="stat-label">Selisih (filter)</div><div class="stat-value ${inc - exp < 0 ? 'text-red' : ''}">${rupiah(inc - exp)}</div></div>`;
      $('#list').innerHTML = txTable(list, true);
    };
    draw();
    ['tf', 'cf', 'from', 'to', 'q'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $$('[data-new]', el).forEach((b) => (b.onclick = () => txForm(b.dataset.new)));
    $('#exportBtn').onclick = () => {
      const rows = [['Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Jumlah']];
      filtered().forEach((t) => rows.push([t.date, t.type === 'income' ? 'Masuk' : 'Keluar', t.category, t.note, t.type === 'income' ? t.amount : -t.amount]));
      downloadFile('kas.csv', toCSV(rows), 'text/csv');
    };
    $('#list').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const t = state.transactions.find((x) => x.id === (b.dataset.edit || b.dataset.del));
      if (b.dataset.edit) txForm(t.type, t);
      if (b.dataset.del && allowDel('Hapus transaksi kas: ' + ((state.transactions.find((x) => x.id === b.dataset.del) || {}).note || '') + '?')) {
        state.transactions = state.transactions.filter((x) => x.id !== t.id);
        save(); render(); toast('Transaksi dihapus');
      }
    };
  }

  function txForm(type, t) {
    const isNew = !t;
    const cats = (type === 'income' ? state.settings.incomeCategories : state.settings.expenseCategories)
      .filter((c) => c !== CAT_SALE && c !== CAT_PURCHASE);
    t = t || { date: today(), category: cats[0], amount: '', note: '' };
    openModal((isNew ? 'Catat ' : 'Edit ') + (type === 'income' ? 'Pemasukan' : 'Pengeluaran'), `
      <form id="f" class="form-grid">
        <div><label>Tanggal</label><input name="date" type="date" value="${t.date}" required></div>
        <div><label>Kategori</label><select name="category">${cats.map((c) => `<option ${c === t.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="full"><label>Jumlah (Rp)</label><input name="amount" type="number" min="1" step="any" value="${t.amount}" required></div>
        <div class="full"><label>Keterangan</label><input name="note" value="${esc(t.note)}" placeholder="mis. Bayar listrik bulan ini"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const data = { date: fd.date, category: fd.category, amount: num(fd.amount), note: fd.note.trim() };
        if (isNew) addTransaction(Object.assign({ type }, data));
        else Object.assign(t, data);
        save(); closeModal(); render(); toast('Transaksi disimpan');
      };
    });
  }

  // =========================================================
  // MEMBER & POIN PELANGGAN
  // =========================================================
  // Saldo poin = jumlah catatan di state.pointLog (dapat +, tukar −, koreksi ±), jadi selalu bisa ditelusuri.
  // Poin didapat dari total yang dibayar (setelah promo, diskon & tukar poin). Tukar poin = potongan faktur
  // (mengurangi pendapatan seperti diskon), nilainya 1 poin = settings.pointValue rupiah.
  const PT = () => state.settings.points;
  const memberOf = (id) => state.members.find((m) => m.id === id);
  const pointsOf = (id) => round2(state.pointLog.filter((l) => l.memberId === id).reduce((a, l) => a + l.points, 0));
  const pointsEarnFor = (amount) => (PT().on && PT().per > 0 ? Math.floor(round2(amount) / PT().per) : 0);
  function findMember(q) {
    const s = String(q || '').trim().toLowerCase();
    if (!s) return null;
    const ph = normPhone(s);
    return state.members.find((m) => m.active !== false && (m.code.toLowerCase() === s || (ph && m.phone === ph))) || null;
  }
  function memberStats(id) {
    const sales = state.sales.filter((x) => x.memberId === id);
    return { count: sales.length, total: round2(sales.reduce((a, x) => a + x.total - (x.returned || 0), 0)), last: sales.map((x) => x.date).sort().pop() || '' };
  }
  function nextMemberCode() {
    state.counters.member = (state.counters.member || 0) + 1;
    return 'M' + pad(state.counters.member, 5);
  }
  /** Catat poin sebuah penjualan kasir (dipanggil setelah faktur tersimpan). */
  function bookInvoicePoints(inv) {
    if (!inv.memberId) return;
    if (inv.pointsUsed) state.pointLog.push({ id: uid(), memberId: inv.memberId, date: inv.date, points: -inv.pointsUsed, type: 'redeem', ref: inv.id, note: 'Tukar poin ' + inv.no, by: who() });
    if (inv.pointsEarned) state.pointLog.push({ id: uid(), memberId: inv.memberId, date: inv.date, points: inv.pointsEarned, type: 'earn', ref: inv.id, note: 'Belanja ' + inv.no, by: who() });
  }
  /** Retur: tarik kembali poin sebanding nilai retur (maks. poin yang didapat dari faktur itu). */
  function reversePointsForReturn(inv, r) {
    if (!inv.memberId || !inv.pointsEarned) return;
    const taken = -state.pointLog.filter((l) => l.ref === inv.id && l.type === 'reverse').reduce((a, l) => a + l.points, 0);
    const pts = Math.min(inv.pointsEarned - taken, Math.ceil(round2(r.total) / PT().per));
    if (pts > 0) { state.pointLog.push({ id: uid(), memberId: inv.memberId, date: r.date, points: -pts, type: 'reverse', ref: inv.id, retId: r.id, note: 'Retur ' + r.no + ' (' + inv.no + ')', by: who() }); r.pointsReversed = pts; }
  }

  function memberForm(m) {
    const isNew = !m;
    m = m || { name: '', phone: '', code: '', birth: '', note: '', active: true };
    openModal(isNew ? 'Daftarkan Member' : 'Ubah Member ' + m.code, `
      <form id="f" class="form-grid">
        <div class="full"><label>Nama</label><input name="name" value="${esc(m.name)}" required maxlength="60"></div>
        <div><label>No. WhatsApp</label><input name="phone" type="tel" value="${m.phone ? '0' + m.phone.slice(2) : ''}" placeholder="08xx…"></div>
        <div><label>No. kartu member</label><input name="code" value="${esc(m.code)}" placeholder="${isNew ? 'otomatis (M000xx)' : ''}" maxlength="30"></div>
        <div><label>Tanggal lahir <span class="muted">(opsional)</span></label><input name="birth" type="date" value="${m.birth || ''}"></div>
        <div style="display:flex;align-items:flex-end"><label style="display:flex;gap:8px;align-items:center;margin:0;color:var(--text)"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''} style="width:auto"> Aktif</label></div>
        <div class="full"><label>Catatan</label><input name="note" value="${esc(m.note || '')}"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const name = fd.name.trim();
        const phone = normPhone(fd.phone);
        if (fd.phone.trim() && !validPhone(phone)) return toast('Nomor WhatsApp tidak valid.', 'error');
        if (phone && state.members.some((x) => x !== m && x.phone === phone)) return toast('Nomor ini sudah terdaftar sebagai member lain.', 'error');
        const code = fd.code.trim().toUpperCase();
        if (code && state.members.some((x) => x !== m && x.code === code)) return toast(`No. kartu ${code} sudah dipakai.`, 'error');
        const data = { name, phone, birth: fd.birth, note: fd.note.trim(), active: !!fd.active };
        if (isNew) { m = Object.assign({ id: uid(), code: code || nextMemberCode(), joined: today() }, data); state.members.push(m); }
        else Object.assign(m, data, code ? { code } : {});
        if (phone) setPhone(name, phone);
        logAct((isNew ? 'Mendaftarkan' : 'Mengubah') + ' member ' + m.code + ' ' + name);
        save(); closeModal(); render(); toast(isNew ? `Member ${m.code} terdaftar` : 'Member disimpan');
      };
    });
  }

  function memberCardHTML(m) {
    const s = state.settings;
    return `<div class="member-card">
      <div class="mc-top">${s.logo ? `<img src="${s.logo}" alt="">` : ''}<div><strong>${esc(s.name)}</strong><small>KARTU MEMBER</small></div></div>
      <div class="mc-name">${esc(m.name)}</div>
      <div class="mc-code">${esc(m.code)}</div>
      <div class="mc-foot"><span>Sejak ${fmtDate(m.joined)}</span>${m.phone ? `<span>${esc(fmtPhone(m.phone))}</span>` : ''}</div>
    </div>`;
  }

  function memberDetail(m) {
    const bal = pointsOf(m.id), st = memberStats(m.id);
    const log = state.pointLog.filter((l) => l.memberId === m.id).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    const typeName = { earn: ['Dapat', 'badge-green'], redeem: ['Tukar', 'badge-blue'], reverse: ['Retur', 'badge-yellow'], adjust: ['Koreksi', 'badge-gray'], expire: ['Kedaluwarsa', 'badge-red'] };
    openModal('Member ' + m.code, `<div id="mdBox">
      <div class="member-head">
        ${memberCardHTML(m)}
        <div>
          <div class="muted">Saldo poin</div><div class="stat-value">${fmtNum(bal)} <span style="font-size:14px" class="muted">≈ ${rupiah(bal * PT().value)}</span></div>
          <div class="muted mt" style="font-size:13px">${fmtNum(st.count)} transaksi · total belanja ${rupiah(st.total)}${st.last ? ' · terakhir ' + fmtDate(st.last) : ''}</div>
          ${m.birth ? `<div class="muted" style="font-size:13px">Ulang tahun ${fmtDate(m.birth).replace(/ \d{4}$/, '')}</div>` : ''}
          <div class="toolbar mt" style="margin-bottom:0">
            <button class="btn btn-sm" id="mdEdit">Ubah</button>
            ${can('delete') ? '<button class="btn btn-sm" id="mdAdj">± Koreksi poin</button>' : ''}
            <button class="btn btn-sm" id="mdCard">🖨 Cetak kartu</button>
            ${m.phone ? '<button class="btn btn-sm btn-wa" id="mdWa">📱 Info poin</button>' : ''}
          </div>
        </div>
      </div>
      <h3 class="mt">Riwayat Poin</h3>
      <div class="table-wrap" style="max-height:300px"><table><thead><tr><th>Tanggal</th><th>Jenis</th><th>Keterangan</th><th class="num">Poin</th></tr></thead>
        <tbody>${log.length ? log.map((l) => `<tr><td>${fmtDate(l.date)}</td><td><span class="badge ${typeName[l.type][1]}">${typeName[l.type][0]}</span></td><td>${esc(l.note)}${l.by ? ` <span class="muted">· ${esc(l.by)}</span>` : ''}</td><td class="num ${l.points < 0 ? 'text-red' : 'text-green'}">${l.points > 0 ? '+' : ''}${fmtNum(l.points)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">Belum ada riwayat poin.</td></tr>'}</tbody></table></div>
      <div class="form-actions"><button class="btn" data-close>Tutup</button></div></div>`, (root) => {
      $('#mdEdit', root).onclick = () => memberForm(m);
      $('#mdCard', root).onclick = () => printHTML(`<div class="print-area" style="display:flex;justify-content:center;padding-top:20px">${memberCardHTML(m)}</div>`);
      if ($('#mdWa', root)) $('#mdWa', root).onclick = () => openWa(m.phone, [`Halo ${m.name} 👋`, '', `Saldo poin member *${state.settings.name}* Anda (${m.code}): *${fmtNum(bal)} poin*${bal ? ` (senilai ${rupiah(bal * PT().value)})` : ''}.`,
        `Setiap belanja ${rupiah(PT().per)} dapat 1 poin; tukarkan minimal ${fmtNum(PT().minRedeem)} poin saat belanja di kasir.`, '', 'Terima kasih sudah berbelanja 🙏'].join('\n'));
      if ($('#mdAdj', root)) $('#mdAdj', root).onclick = () => {
        const v = prompt(`Koreksi poin ${m.name} (saldo ${fmtNum(bal)}).\nIsi angka positif untuk menambah, negatif untuk mengurangi:`);
        if (v === null) return;
        const pts = Math.round(num(v));
        if (!pts) return toast('Isi jumlah poin.', 'error');
        if (bal + pts < 0) return toast('Saldo poin tidak boleh minus.', 'error');
        const why = prompt('Alasan koreksi:') || '';
        if (!why.trim()) return toast('Isi alasan koreksi.', 'error');
        state.pointLog.push({ id: uid(), memberId: m.id, date: today(), points: pts, type: 'adjust', note: why.trim(), by: who() });
        logAct(`Koreksi poin ${m.code} ${pts > 0 ? '+' : ''}${pts}: ${why.trim()}`);
        save(); memberDetail(m); toast('Poin dikoreksi');
      };
    }, true);
  }

  function renderMembers(el) {
    const p = PT();
    const m = monthKey(today());
    const monthLog = state.pointLog.filter((l) => monthKey(l.date) === m);
    const outstanding = state.members.reduce((a, x) => a + Math.max(0, pointsOf(x.id)), 0);
    const bdays = state.members.filter((x) => x.active !== false && x.birth && x.birth.slice(5, 7) === today().slice(5, 7));
    el.innerHTML = `<div id="memPage">
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Member aktif</div><div class="stat-value">${fmtNum(state.members.filter((x) => x.active !== false).length)}</div><div class="stat-sub">${fmtNum(state.members.filter((x) => monthKey(x.joined) === m).length)} baru bulan ini</div></div>
        <div class="card"><div class="stat-label">Poin beredar</div><div class="stat-value">${fmtNum(outstanding)}</div><div class="stat-sub">kewajiban ≈ ${rupiah(outstanding * p.value)}</div></div>
        <div class="card"><div class="stat-label">Poin bulan ini</div><div class="stat-value">+${fmtNum(monthLog.filter((l) => l.type === 'earn').reduce((a, l) => a + l.points, 0))}</div><div class="stat-sub">ditukar ${fmtNum(-monthLog.filter((l) => l.type === 'redeem').reduce((a, l) => a + l.points, 0))} poin</div></div>
        <div class="card"><div class="stat-label">Belanja member bulan ini</div><div class="stat-value">${rupiah(state.sales.filter((x) => x.memberId && monthKey(x.date) === m).reduce((a, x) => a + x.total, 0))}</div><div class="stat-sub">dari total ${rupiah(state.sales.filter((x) => monthKey(x.date) === m).reduce((a, x) => a + x.total, 0))}</div></div>
      </div>
      <div class="card mt">
        <form id="ptf" class="toolbar" style="margin:0;flex-wrap:wrap">
          <label class="inline"><input type="checkbox" name="on" ${p.on ? 'checked' : ''}> <strong>Program poin aktif</strong></label>
          <label class="inline">Dapat 1 poin tiap belanja Rp <input name="per" type="number" min="1" step="any" value="${p.per}" style="width:100px"></label>
          <label class="inline">1 poin = Rp <input name="value" type="number" min="0.01" step="any" value="${p.value}" style="width:80px"></label>
          <label class="inline">Tukar minimal <input name="minRedeem" type="number" min="1" step="1" value="${p.minRedeem}" style="width:70px"> poin</label>
          <label class="inline">Maks. <input name="maxPct" type="number" min="1" max="100" step="1" value="${p.maxPct}" style="width:60px">% dari belanja</label>
          ${can('delete') ? '<button class="btn btn-sm btn-primary">Simpan</button>' : ''}
        </form>
        <div class="muted" style="font-size:12px;margin-top:6px">Setara cashback ${fmtPct(p.per > 0 ? p.value / p.per : 0)} dari belanja. Poin ditukar di Kasir sebagai potongan harga.</div>
      </div>
      ${bdays.length ? `<div class="card mt bday">🎂 Ulang tahun bulan ini: ${bdays.map((x) => `<a href="#" data-view="${x.id}">${esc(x.name)}</a> (${+x.birth.slice(8)} ${MONTHS[+x.birth.slice(5, 7) - 1]})`).join(', ')}</div>` : ''}
      <div class="toolbar mt"><input id="mq" placeholder="🔍 Cari nama, no. kartu, atau WA…" style="max-width:320px"><span class="spacer"></span><button class="btn btn-primary" id="addM">+ Member</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>No. Kartu</th><th>Nama</th><th>WhatsApp</th><th class="num">Poin</th><th class="num">Transaksi</th><th class="num">Total Belanja</th><th>Terakhir</th><th></th></tr></thead>
        <tbody id="mrows"></tbody></table></div></div>`;
    const draw = () => {
      const q = $('#mq').value.trim().toLowerCase();
      const rows = state.members.filter((x) => !q || (x.name + ' ' + x.code + ' ' + x.phone).toLowerCase().includes(q) || (normPhone(q) && x.phone.includes(normPhone(q))))
        .map((x) => Object.assign({ m: x, pts: pointsOf(x.id) }, memberStats(x.id))).sort((a, b) => b.total - a.total || a.m.name.localeCompare(b.m.name));
      $('#mrows').innerHTML = rows.length ? rows.map((r) => `<tr class="${r.m.active === false ? 'plan-off' : ''}">
        <td><span class="promo-code">${esc(r.m.code)}</span></td><td><a href="#" data-view="${r.m.id}"><strong>${esc(r.m.name)}</strong></a>${r.m.active === false ? ' <span class="badge badge-gray">nonaktif</span>' : ''}</td>
        <td>${r.m.phone ? esc(fmtPhone(r.m.phone)) : '<span class="muted">—</span>'}</td><td class="num"><strong>${fmtNum(r.pts)}</strong></td>
        <td class="num">${fmtNum(r.count)}</td><td class="num">${rupiah(r.total)}</td><td>${r.last ? fmtDate(r.last) : '<span class="muted">—</span>'}</td>
        <td class="actions"><button class="btn btn-sm" data-view="${r.m.id}">Detail</button></td></tr>`).join('')
        : `<tr><td colspan="8" class="empty">${state.members.length ? 'Tidak ditemukan.' : 'Belum ada member. Daftarkan pelanggan tetap agar mereka mengumpulkan poin setiap belanja.'}</td></tr>`;
    };
    $('#mq').oninput = draw;
    $('#addM').onclick = () => memberForm();
    $('#memPage').addEventListener('click', (e) => { const a = e.target.closest('[data-view]'); if (!a) return; e.preventDefault(); memberDetail(memberOf(a.dataset.view)); });
    $('#ptf').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const np = { on: !!fd.on, per: num(fd.per), value: num(fd.value), minRedeem: Math.max(1, Math.round(num(fd.minRedeem))), maxPct: Math.min(100, Math.max(1, Math.round(num(fd.maxPct)))) };
      if (!(np.per > 0 && np.value > 0)) return toast('Isi nilai poin yang benar.', 'error');
      if (np.value / np.per > 0.2 && !confirm(`Cashback ${fmtPct(np.value / np.per)} cukup besar. Tetap simpan?`)) return;
      state.settings.points = np; logAct('Mengubah aturan poin member'); save(); render(); toast('Aturan poin disimpan');
    };
    draw();
  }

  // =========================================================
  // PROMO OTOMATIS (berlaku di kasir)
  // =========================================================
  // type: 'pct'  = diskon % harga barang       'rp'  = potongan Rp per satuan dasar
  //       'bxgy' = beli X gratis Y (barang yang sama, satuan dasar)
  //       'min'  = diskon belanja minimal (seluruh transaksi)
  // Jadwal: start/end (tanggal), days (0=Minggu…6=Sabtu, kosong = setiap hari), timeFrom/timeTo (boleh lewat tengah malam).
  // code: jika diisi, promo hanya berlaku setelah kode dimasukkan di kasir.
  // Per baris dipilih SATU promo barang yang paling menguntungkan pembeli; promo barang tidak digabung
  // dengan harga grosir — yang lebih murah yang dipakai. Promo belanja minimal dihitung setelah promo barang.
  const PROMO_TYPES = { pct: 'Diskon % barang', rp: 'Potongan harga barang', bxgy: 'Beli X gratis Y', min: 'Diskon belanja minimal' };
  const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const hhmm = (d) => pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);

  function promoLive(pr, now = new Date()) {
    if (!pr.active) return false;
    const d = isoDate(now);
    if (pr.start && d < pr.start) return false;
    if (pr.end && d > pr.end) return false;
    if (pr.days && pr.days.length && !pr.days.includes(now.getDay())) return false;
    if (pr.timeFrom && pr.timeTo) {
      const t = hhmm(now);
      if (pr.timeFrom <= pr.timeTo ? !(t >= pr.timeFrom && t < pr.timeTo) : !(t >= pr.timeFrom || t < pr.timeTo)) return false;
    }
    return true;
  }
  function promoStatus(pr) {
    if (!pr.active) return ['Nonaktif', 'badge-gray'];
    if (pr.end && today() > pr.end) return ['Berakhir', 'badge-red'];
    if (pr.start && today() < pr.start) return ['Terjadwal', 'badge-blue'];
    return promoLive(pr) ? ['Berlaku sekarang', 'badge-green'] : ['Di luar jadwal', 'badge-yellow'];
  }
  const promoHits = (pr, p) => pr.type !== 'min' && (pr.scope === 'cat' ? (pr.cats || []).includes(p.category) : pr.scope === 'items' ? (pr.pids || []).includes(p.id) : true);
  const codeOk = (pr, code) => !pr.code || pr.code.trim().toLowerCase() === String(code || '').trim().toLowerCase();
  const livePromos = (code) => state.promos.filter((pr) => promoLive(pr) && codeOk(pr, code));

  function promoRule(pr) {
    if (pr.type === 'pct') return `Diskon ${fmtNum(pr.value)}%`;
    if (pr.type === 'rp') return `Potongan ${rupiah(pr.value)} per satuan`;
    if (pr.type === 'bxgy') return `Beli ${fmtNum(pr.buy)} gratis ${fmtNum(pr.free)}`;
    return `Belanja ≥ ${rupiah(pr.minTotal)}: ${pr.mode === 'pct' ? `diskon ${fmtNum(pr.value)}%${pr.maxDisc ? ' (maks. ' + rupiah(pr.maxDisc) + ')' : ''}` : 'potongan ' + rupiah(pr.value)}`;
  }
  function promoScopeText(pr) {
    if (pr.type === 'min') return 'Seluruh transaksi';
    if (pr.scope === 'cat') return 'Kategori: ' + (pr.cats || []).join(', ');
    if (pr.scope === 'items') { const n = (pr.pids || []).map((id) => (product(id) || {}).name).filter(Boolean); return n.length <= 3 ? n.join(', ') : n.slice(0, 3).join(', ') + ` +${n.length - 3} lainnya`; }
    return 'Semua barang';
  }
  function promoSchedText(pr) {
    const parts = [];
    if (pr.start || pr.end) parts.push((pr.start ? fmtDate(pr.start) : '…') + ' – ' + (pr.end ? fmtDate(pr.end) : 'seterusnya'));
    if (pr.days && pr.days.length && pr.days.length < 7) parts.push(pr.days.slice().sort().map((d) => DAY_NAMES[d]).join(', '));
    if (pr.timeFrom && pr.timeTo) parts.push(pr.timeFrom + '–' + pr.timeTo);
    return parts.join(' · ') || 'Setiap saat';
  }

  /** Potongan satu promo barang untuk satu baris (harga normal baris = qty × unitList). */
  function lineDiscFor(pr, i, unitList) {
    const lineList = i.qty * unitList;
    let d = 0;
    if (pr.type === 'pct') d = lineList * Math.min(100, pr.value) / 100;
    else if (pr.type === 'rp') d = pr.value * bq(i);
    else if (pr.type === 'bxgy' && fac(i) === 1) d = Math.floor(round2(i.qty) / (pr.buy + pr.free) + 1e-9) * pr.free * unitList;
    return Math.round(Math.max(0, Math.min(d, lineList)));
  }

  /**
   * Terapkan promo ke item keranjang (mengubah item): set price/listPrice/promoDisc/promo/promoId.
   * Item harus sudah berharga eceran/grosir (repriceCart). Mengembalikan ringkasan promo.
   */
  function applyPromos(items, code) {
    const live = livePromos(code);
    const itemPromos = live.filter((pr) => pr.type !== 'min');
    items.forEach((i) => {
      delete i.promoDisc; delete i.promo; delete i.promoId;
      const p = product(i.productId);
      if (!p || !itemPromos.length) return;
      const unitList = fac(i) > 1 ? i.price : (i.listPrice || i.price); // harga normal (tanpa grosir)
      let best = null, bestD = 0;
      itemPromos.forEach((pr) => { if (!promoHits(pr, p)) return; const d = lineDiscFor(pr, i, unitList); if (d > bestD) { best = pr; bestD = d; } });
      if (!best) return;
      // bandingkan dengan harga grosir: pakai yang total barisnya lebih murah
      if (i.qty * unitList - bestD >= i.qty * i.price) return;
      i.price = unitList;
      i.promoDisc = bestD; i.promo = best.name; i.promoId = best.id;
    });
    const sub = items.reduce((a, i) => a + i.qty * i.price, 0);
    const lineDisc = items.reduce((a, i) => a + (i.promoDisc || 0), 0);
    const after = sub - lineDisc;
    let trx = null;
    live.filter((pr) => pr.type === 'min' && after >= pr.minTotal).forEach((pr) => {
      let d = pr.mode === 'pct' ? after * Math.min(100, pr.value) / 100 : pr.value;
      if (pr.mode === 'pct' && pr.maxDisc) d = Math.min(d, pr.maxDisc);
      d = Math.round(Math.max(0, Math.min(d, after)));
      if (d > 0 && (!trx || d > trx.amount)) trx = { id: pr.id, name: pr.name, amount: d };
    });
    // promo belanja minimal terdekat yang belum tercapai (untuk saran ke pembeli)
    const next = live.filter((pr) => pr.type === 'min' && after < pr.minTotal).sort((a, b) => a.minTotal - b.minTotal)[0];
    const byId = {};
    items.forEach((i) => { if (i.promoDisc) { const x = byId[i.promoId] || (byId[i.promoId] = { id: i.promoId, name: i.promo, amount: 0 }); x.amount += i.promoDisc; } });
    if (trx) byId[trx.id] = Object.assign({}, trx);
    return { sub, lineDisc, trx, total: lineDisc + (trx ? trx.amount : 0), list: Object.values(byId), next: next ? { name: next.name, gap: next.minTotal - after, rule: promoRule(next) } : null };
  }
  /** Harga bersih per satuan setelah promo barang & diskon faktur — dipakai retur dan analisis laba. */
  function netUnitPrice(inv, i) {
    const lp = inv.items.reduce((a, x) => a + (x.promoDisc || 0), 0);
    const base = (inv.subtotal ?? inv.items.reduce((a, x) => a + x.qty * x.price, 0)) - lp;
    const f = base > 0 ? inv.total / base : 0;
    return (i.price - (i.promoDisc || 0) / i.qty) * f;
  }
  /** Promo yang berlaku sekarang untuk barang ini tanpa kode (penanda di kasir). */
  const promoBadge = (p) => { const pr = livePromos('').find((x) => !x.code && promoHits(x, p)); return pr ? promoRule(pr) : ''; };
  function promoUsage(pr, from, to) {
    let n = 0, amt = 0;
    state.sales.forEach((s) => { if ((from && s.date < from) || (to && s.date > to)) return; const x = (s.promos || []).find((y) => y.id === pr.id); if (x) { n++; amt += x.amount; } });
    return { n, amt };
  }

  function renderPromos(el) {
    const m = monthKey(today());
    const list = state.promos.slice().sort((a, b) => (promoStatus(a)[0] !== 'Berlaku sekarang') - (promoStatus(b)[0] !== 'Berlaku sekarang') || a.name.localeCompare(b.name));
    const liveN = state.promos.filter((pr) => promoLive(pr)).length;
    const usedMonth = state.sales.filter((s) => monthKey(s.date) === m).reduce((a, s) => a + (s.promos || []).reduce((b, x) => b + x.amount, 0), 0);
    el.innerHTML = `
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Promo berlaku sekarang</div><div class="stat-value">${liveN}</div><div class="stat-sub">dari ${state.promos.length} promo</div></div>
        <div class="card"><div class="stat-label">Potongan promo bulan ini</div><div class="stat-value">${rupiah(usedMonth)}</div><div class="stat-sub">sudah mengurangi pendapatan</div></div>
        <div class="card"><div class="stat-label">Transaksi dengan promo (bulan ini)</div><div class="stat-value">${fmtNum(state.sales.filter((s) => monthKey(s.date) === m && (s.promos || []).length).length)}</div><div class="stat-sub">dari ${fmtNum(state.sales.filter((s) => monthKey(s.date) === m).length)} transaksi</div></div>
      </div>
      <div class="toolbar mt"><span class="muted" style="font-size:13px">Promo otomatis diterapkan di <a href="#kasir">Kasir</a>. Promo berkode hanya berlaku setelah kodenya dimasukkan.</span><span class="spacer"></span><button class="btn btn-primary" id="addPromo">+ Promo</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Promo</th><th>Aturan</th><th>Berlaku untuk</th><th>Jadwal</th><th>Status</th><th class="num">Dipakai bulan ini</th><th></th></tr></thead>
        <tbody>${list.length ? list.map((pr) => { const st = promoStatus(pr); const u = promoUsage(pr, m + '-01', m + '-31'); return `<tr>
          <td style="white-space:normal"><strong>${esc(pr.name)}</strong>${pr.code ? `<br><span class="promo-code">KODE: ${esc(pr.code)}</span>` : ''}</td>
          <td style="white-space:normal">${esc(promoRule(pr))}</td>
          <td style="white-space:normal;max-width:220px">${esc(promoScopeText(pr))}</td>
          <td style="white-space:normal">${esc(promoSchedText(pr))}</td>
          <td><span class="badge ${st[1]}">${st[0]}</span></td>
          <td class="num">${u.n ? `${fmtNum(u.n)} trx<br><span class="muted" style="font-size:12px">${rupiah(u.amt)}</span>` : '<span class="muted">—</span>'}</td>
          <td class="actions"><button class="btn btn-sm" data-tgl="${pr.id}">${pr.active ? 'Matikan' : 'Aktifkan'}</button><button class="btn btn-sm" data-edit="${pr.id}">Ubah</button><button class="btn btn-sm" data-dup="${pr.id}" title="Duplikat">⧉</button><button class="icon-btn" data-del="${pr.id}" title="Hapus">🗑</button></td></tr>`; }).join('')
          : '<tr><td colspan="7" class="empty">Belum ada promo. Contoh: <em>Diskon 10% kategori Minuman setiap Jumat</em>, <em>Beli 2 gratis 1</em>, atau <em>Belanja ≥ Rp 100.000 potong Rp 5.000</em>.</td></tr>'}</tbody>
      </table></div>`;
    $('#addPromo').onclick = () => promoForm();
    el.querySelector('tbody').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const pr = state.promos.find((x) => x.id === (b.dataset.tgl || b.dataset.edit || b.dataset.dup || b.dataset.del));
      if (!pr) return;
      if (b.dataset.tgl) { pr.active = !pr.active; logAct((pr.active ? 'Mengaktifkan' : 'Mematikan') + ' promo ' + pr.name); save(); render(); return; }
      if (b.dataset.edit) return promoForm(pr);
      if (b.dataset.dup) return promoForm(Object.assign(structuredClone(pr), { id: '', name: pr.name + ' (salinan)', active: false }));
      if (b.dataset.del) {
        if (!allowDel(`Hapus promo "${pr.name}"? Transaksi yang sudah memakai promo ini tidak berubah.`)) return;
        state.promos = state.promos.filter((x) => x !== pr); save(); render(); toast('Promo dihapus');
      }
    };
  }

  function promoForm(pr) {
    const isNew = !pr || !pr.id;
    pr = Object.assign({ name: '', type: 'pct', value: 10, mode: 'pct', buy: 2, free: 1, minTotal: 100000, maxDisc: 0, scope: 'all', cats: [], pids: [], start: today(), end: '', days: [], timeFrom: '', timeTo: '', code: '', active: true }, pr || {});
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    const prods = state.products.slice().sort((a, b) => a.name.localeCompare(b.name));
    openModal(isNew ? 'Promo Baru' : 'Ubah Promo', `
      <form id="f">
        <div class="form-grid">
          <div class="full"><label>Nama promo (tampil di struk)</label><input name="name" value="${esc(pr.name)}" placeholder="mis. Jumat Hemat Minuman" required maxlength="40"></div>
          <div><label>Jenis promo</label><select name="type">${Object.entries(PROMO_TYPES).map(([k, v]) => `<option value="${k}" ${k === pr.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="t-pct"><label>Diskon (%)</label><input name="pctValue" type="number" min="0.01" max="100" step="any" value="${pr.type === 'pct' ? pr.value : 10}"></div>
          <div class="t-rp"><label>Potongan per satuan dasar (Rp)</label><input name="rpValue" type="number" min="1" step="any" value="${pr.type === 'rp' ? pr.value : 500}"></div>
          <div class="t-bxgy"><label>Beli (jumlah dibayar)</label><input name="buy" type="number" min="1" step="1" value="${pr.buy}"></div>
          <div class="t-bxgy"><label>Gratis</label><input name="free" type="number" min="1" step="1" value="${pr.free}"></div>
          <div class="t-min"><label>Minimal belanja (Rp)</label><input name="minTotal" type="number" min="1" step="any" value="${pr.minTotal}"></div>
          <div class="t-min"><label>Bentuk diskon</label><select name="mode"><option value="pct" ${pr.mode === 'pct' ? 'selected' : ''}>Persen (%)</option><option value="rp" ${pr.mode === 'rp' ? 'selected' : ''}>Potongan (Rp)</option></select></div>
          <div class="t-min"><label class="m-lbl">Diskon</label><input name="minValue" type="number" min="0.01" step="any" value="${pr.type === 'min' ? pr.value : 5}"></div>
          <div class="t-min m-pct"><label>Maksimal potongan (Rp, 0 = tanpa batas)</label><input name="maxDisc" type="number" min="0" step="any" value="${pr.maxDisc || 0}"></div>
          <div class="full t-scope"><label>Berlaku untuk</label>
            <div class="chips" id="scopeChips">${[['all', 'Semua barang'], ['cat', 'Kategori'], ['items', 'Barang tertentu']].map(([k, v]) => `<label class="chip ${pr.scope === k ? 'active' : ''}"><input type="radio" name="scope" value="${k}" ${pr.scope === k ? 'checked' : ''} hidden>${v}</label>`).join('')}</div>
            <div class="s-cat pick-list">${cats.length ? cats.map((c) => `<label><input type="checkbox" name="cats" value="${esc(c)}" ${pr.cats.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('') : '<span class="muted">Belum ada kategori barang.</span>'}</div>
            <div class="s-items"><input id="pq" placeholder="Cari barang…" style="margin:6px 0"><div class="pick-list tall">${prods.map((p) => `<label data-n="${esc((p.name + ' ' + p.sku).toLowerCase())}"><input type="checkbox" name="pids" value="${p.id}" ${pr.pids.includes(p.id) ? 'checked' : ''}> ${esc(p.name)} <span class="muted">${rupiah(p.sellPrice)}</span></label>`).join('')}</div></div>
          </div>
          <div><label>Mulai</label><input name="start" type="date" value="${pr.start}"></div>
          <div><label>Selesai <span class="muted">(kosong = seterusnya)</span></label><input name="end" type="date" value="${pr.end}"></div>
          <div class="full"><label>Hari <span class="muted">(tidak dicentang = setiap hari)</span></label><div class="chips">${DAY_NAMES.map((d, k) => `<label class="day-chip"><input type="checkbox" name="days" value="${k}" ${pr.days.includes(k) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
          <div><label>Jam mulai <span class="muted">(opsional)</span></label><input name="timeFrom" type="time" value="${pr.timeFrom}"></div>
          <div><label>Jam selesai</label><input name="timeTo" type="time" value="${pr.timeTo}"></div>
          <div><label>Kode voucher <span class="muted">(opsional)</span></label><input name="code" value="${esc(pr.code)}" placeholder="mis. HEMAT5" style="text-transform:uppercase" maxlength="20"></div>
          <div style="display:flex;align-items:flex-end"><label style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" name="active" ${pr.active ? 'checked' : ''} style="width:auto"> Aktif</label></div>
          <div class="full" id="promoWarn"></div>
        </div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan Promo</button></div>
      </form>`, (root) => {
      const f = $('#f', root);
      const read = () => {
        const fd = new FormData(f);
        const type = fd.get('type');
        const o = { name: (fd.get('name') || '').trim(), type, scope: type === 'min' ? 'all' : fd.get('scope'),
          cats: fd.getAll('cats'), pids: fd.getAll('pids'), start: fd.get('start'), end: fd.get('end'),
          days: fd.getAll('days').map(Number), timeFrom: fd.get('timeFrom'), timeTo: fd.get('timeTo'),
          code: (fd.get('code') || '').trim().toUpperCase(), active: fd.get('active') === 'on' };
        if (type === 'pct') o.value = num(fd.get('pctValue'));
        if (type === 'rp') o.value = num(fd.get('rpValue'));
        if (type === 'bxgy') { o.buy = Math.round(num(fd.get('buy'))); o.free = Math.round(num(fd.get('free'))); }
        if (type === 'min') { o.minTotal = num(fd.get('minTotal')); o.mode = fd.get('mode'); o.value = num(fd.get('minValue')); o.maxDisc = o.mode === 'pct' ? num(fd.get('maxDisc')) : 0; }
        if (o.scope !== 'cat') o.cats = [];
        if (o.scope !== 'items') o.pids = [];
        return o;
      };
      const sync = () => {
        const o = read();
        ['pct', 'rp', 'bxgy', 'min'].forEach((t) => $$('.t-' + t, root).forEach((x) => (x.hidden = o.type !== t)));
        $('.t-scope', root).hidden = o.type === 'min';
        $('.s-cat', root).hidden = o.scope !== 'cat';
        $('.s-items', root).hidden = o.scope !== 'items';
        $$('#scopeChips .chip', root).forEach((c) => c.classList.toggle('active', $('input', c).checked));
        $$('.day-chip', root).forEach((c) => c.classList.toggle('active', $('input', c).checked));
        $('.m-pct', root).hidden = o.type !== 'min' || o.mode !== 'pct';
        $('.m-lbl', root).textContent = o.mode === 'pct' ? 'Diskon (%)' : 'Potongan (Rp)';
        // peringatan: harga promo di bawah modal
        let warn = '';
        if (o.type !== 'min') {
          const hit = state.products.filter((p) => promoHits(o, p));
          const under = hit.filter((p) => {
            const net = o.type === 'pct' ? p.sellPrice * (1 - Math.min(100, o.value || 0) / 100) : o.type === 'rp' ? p.sellPrice - (o.value || 0) : p.sellPrice * (o.buy || 1) / ((o.buy || 1) + (o.free || 0));
            return net < p.buyPrice;
          });
          warn = `<div class="muted" style="font-size:13px">Berlaku untuk ${fmtNum(hit.length)} barang.</div>`
            + (under.length ? `<div class="credit-box bad">⚠️ ${fmtNum(under.length)} barang akan terjual di bawah harga modal: ${under.slice(0, 5).map((p) => esc(p.name)).join(', ')}${under.length > 5 ? ', …' : ''}</div>` : '');
        }
        $('#promoWarn', root).innerHTML = warn;
      };
      f.addEventListener('change', sync);
      f.addEventListener('input', (e) => { if (e.target.id === 'pq') { const q = e.target.value.trim().toLowerCase(); $$('.s-items label', root).forEach((l) => (l.hidden = q && !l.dataset.n.includes(q))); } else sync(); });
      sync();
      f.onsubmit = (e) => {
        e.preventDefault();
        const o = read();
        if (!o.name) return toast('Isi nama promo.', 'error');
        if ((o.type === 'pct' || (o.type === 'min' && o.mode === 'pct')) && !(o.value > 0 && o.value <= 100)) return toast('Diskon persen harus antara 0 dan 100.', 'error');
        if ((o.type === 'rp' || (o.type === 'min' && o.mode === 'rp')) && !(o.value > 0)) return toast('Isi besar potongan.', 'error');
        if (o.type === 'bxgy' && !(o.buy >= 1 && o.free >= 1)) return toast('Isi jumlah beli dan gratis (minimal 1).', 'error');
        if (o.type === 'min' && !(o.minTotal > 0)) return toast('Isi minimal belanja.', 'error');
        if (o.type === 'min' && o.mode === 'rp' && o.value >= o.minTotal) return toast('Potongan harus lebih kecil dari minimal belanja.', 'error');
        if (o.scope === 'cat' && !o.cats.length) return toast('Pilih minimal satu kategori.', 'error');
        if (o.scope === 'items' && !o.pids.length) return toast('Pilih minimal satu barang.', 'error');
        if (o.start && o.end && o.end < o.start) return toast('Tanggal selesai harus setelah tanggal mulai.', 'error');
        if (!!o.timeFrom !== !!o.timeTo) return toast('Isi jam mulai dan jam selesai, atau kosongkan keduanya.', 'error');
        if (o.timeFrom && o.timeFrom === o.timeTo) return toast('Jam mulai dan selesai tidak boleh sama.', 'error');
        if (o.code && state.promos.some((x) => x.id !== pr.id && x.code === o.code)) return toast(`Kode "${o.code}" sudah dipakai promo lain.`, 'error');
        if (isNew) state.promos.push(Object.assign({ id: uid() }, o));
        else Object.assign(state.promos.find((x) => x.id === pr.id), o);
        logAct((isNew ? 'Membuat' : 'Mengubah') + ' promo ' + o.name + ' (' + promoRule(o) + ')');
        save(); closeModal(); render(); toast('Promo disimpan');
      };
    }, true);
  }

  // =========================================================
  // KASIR (POS) & STRUK THERMAL
  // =========================================================
  const CART_KEY = STORAGE_KEY + '-pos-cart';
  let pos = loadCart();
  function loadCart() {
    try { return Object.assign({ items: [], discount: '', code: '', memberId: '', usePoints: '', party: '', method: 'Tunai', received: '' }, JSON.parse(localStorage.getItem(CART_KEY) || '{}')); }
    catch (e) { return { items: [], discount: '', code: '', memberId: '', usePoints: '', party: '', method: 'Tunai', received: '' }; }
  }
  /** Harga keranjang selalu mengikuti harga eceran/grosir sesuai jumlah. */
  function repriceCart() {
    pos.items.forEach((i) => {
      const p = product(i.productId);
      if (!p) return;
      const u = unitDef(p, i.unit);
      i.unit = u.name;
      if (u.factor > 1) i.factor = u.factor; else delete i.factor;
      i.price = unitPrice(p, u, i.qty);
      i.listPrice = u.factor > 1 ? i.price : p.sellPrice;
    });
    pos.promo = applyPromos(pos.items, pos.code);
  }
  /** Jumlah satuan dasar barang ini di keranjang (semua satuan), kecuali baris `skip`. */
  const cartBase = (pid, skip) => pos.items.filter((i) => i.productId === pid && i !== skip).reduce((a, i) => a + bq(i), 0);
  const saveCart = () => { repriceCart(); localStorage.setItem(CART_KEY, JSON.stringify(pos)); };
  // ---- Transaksi ditahan: keranjang disimpan sementara, stoknya dipesan (tidak bisa dijual ke pembeli lain) ----
  const HELD_KEY = STORAGE_KEY + '-pos-held';
  let held = (() => { try { return JSON.parse(localStorage.getItem(HELD_KEY) || '[]'); } catch (e) { return []; } })();
  const saveHeld = () => localStorage.setItem(HELD_KEY, JSON.stringify(held));
  const heldWh = (h) => h.warehouseId || defaultWh();
  const heldQty = (pid, wh = posWh()) => held.filter((h) => heldWh(h) === wh)
    .reduce((a, h) => a + h.cart.items.filter((i) => i.productId === pid).reduce((b, i) => b + bq(i), 0), 0);
  /** Stok yang masih bisa dijual di lokasi kasir = stok lokasi − yang dipesan transaksi ditahan. */
  const available = (p) => Math.max(0, stockAt(p, posWh()) - heldQty(p.id));
  const heldTotal = (h) => h.cart.items.reduce((a, i) => a + i.qty * i.price - (i.promoDisc || 0), 0);

  function holdCart(label) {
    if (!pos.items.length) return false;
    held.push({ id: uid(), label: (label || '').trim() || pos.party.trim() || 'Pelanggan ' + (held.length + 1), time: new Date().toISOString(), warehouseId: posWh(), cart: JSON.parse(JSON.stringify(pos)) });
    saveHeld();
    resetCart();
    return true;
  }

  /** Lanjutkan transaksi ditahan; keranjang yang sedang berjalan ikut ditahan agar tidak hilang. */
  function resumeHeld(id) {
    const h = held.find((x) => x.id === id);
    if (!h) return;
    held = held.filter((x) => x.id !== id);
    let swapped = false;
    if (pos.items.length) { holdCart(''); swapped = true; }
    let movedWh = '';
    if (heldWh(h) !== posWh() && warehouse(heldWh(h)) && !warehouse(heldWh(h)).deleted) {
      state.settings.posWarehouse = heldWh(h); save(); movedWh = whName(heldWh(h));
    }
    pos = Object.assign({ items: [], discount: '', code: '', memberId: '', usePoints: '', party: '', method: 'Tunai', received: '' }, h.cart, { received: '' });
    // sesuaikan dengan stok terkini (barang bisa terhapus atau stok berubah sejak ditahan)
    const notes = [];
    pos.items = pos.items.filter((i) => {
      const p = product(i.productId);
      if (!p) { notes.push('barang terhapus dibuang'); return false; }
      const used = pos.items.filter((x) => x !== i && x.productId === i.productId && x._kept).reduce((a, x) => a + bq(x), 0);
      const av = available(p) - used;
      if (bq(i) > av) { i.qty = fac(i) > 1 ? Math.floor(av / fac(i)) : av; notes.push(`${p.name} disesuaikan ke ${fmtNum(i.qty)} ${i.unit || p.unit}`); }
      i._kept = i.qty > 0;
      return i.qty > 0;
    });
    pos.items.forEach((i) => delete i._kept);
    saveHeld(); saveCart();
    toast(`Melanjutkan "${h.label}"` + (movedWh ? '; lokasi kasir pindah ke ' + movedWh : '') + (swapped ? '; keranjang sebelumnya ditahan' : '') + (notes.length ? ' (' + notes.join(', ') + ')' : ''));
  }

  function holdModal() {
    if (!pos.items.length) return toast('Keranjang masih kosong.', 'error');
    const tt = cartTotals();
    openModal('Tahan Transaksi', `
      <form id="hf" class="form-grid">
        <div class="full muted">${fmtNum(tt.count)} item · ${rupiah(tt.total)}. Stok barangnya dipesan sampai transaksi dilanjutkan atau dihapus.</div>
        <div class="full"><label>Nama / penanda pembeli</label><input name="label" value="${esc(pos.party)}" placeholder="mis. Ibu baju merah, Meja 3" autocomplete="off"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">⏸ Tahan (Enter)</button></div>
      </form>`, (root) => {
      $('#hf', root).onsubmit = (e) => {
        e.preventDefault();
        holdCart($('[name=label]', root).value);
        closeModal(); render(); toast('Transaksi ditahan');
      };
    });
  }

  function heldModal() {
    const timeOf = (iso) => { const d = new Date(iso); const day = isoDate(d); return (day === today() ? '' : fmtDate(day) + ' ') + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2); };
    openModal('Transaksi Ditahan', held.length ? `
      <p class="muted" style="margin-top:0">Klik <strong>Lanjutkan</strong> untuk memindahkan ke keranjang. Jika keranjang sedang berisi, keranjang itu otomatis ditahan.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Pembeli</th><th>Ditahan</th><th>Barang</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>${held.map((h) => `<tr>
          <td><strong>${esc(h.label)}</strong>${multiWh() ? `<div class="muted" style="font-size:11px">${esc(whName(heldWh(h)))}</div>` : ''}</td><td>${timeOf(h.time)}</td>
          <td style="white-space:normal;max-width:300px;font-size:12px">${h.cart.items.map((i) => { const p = product(i.productId); return esc(p ? p.name : '(dihapus)') + ' ×' + fmtNum(i.qty) + (fac(i) > 1 ? ' ' + esc(i.unit) : ''); }).join(', ')}</td>
          <td class="num">${rupiah(heldTotal(h))}</td>
          <td class="actions"><button class="btn btn-sm" data-hdel="${h.id}">Hapus</button><button class="btn btn-sm btn-primary" data-hres="${h.id}">Lanjutkan</button></td>
        </tr>`).join('')}</tbody>
      </table></div>
      <div class="form-actions"><button class="btn" data-close>Tutup</button></div>`
      : '<div class="empty">Tidak ada transaksi yang ditahan.</div><div class="form-actions"><button class="btn" data-close>Tutup</button></div>', (root) => {
      $$('[data-hres]', root).forEach((b) => (b.onclick = () => { resumeHeld(b.dataset.hres); closeModal(); render(); }));
      $$('[data-hdel]', root).forEach((b) => (b.onclick = () => {
        if (!confirm('Hapus transaksi ditahan ini? Stoknya kembali bisa dijual.')) return;
        held = held.filter((x) => x.id !== b.dataset.hdel); saveHeld(); render(); heldModal();
      }));
      const first = $('[data-hres]', root);
      if (first) setTimeout(() => first.focus(), 0);
    }, true);
  }

  const resetCart = () => { pos = { items: [], discount: '', code: '', memberId: '', usePoints: '', party: '', method: pos.method === 'Tunai' ? 'Tunai' : pos.method, received: '' }; saveCart(); };

  function cartTotals() {
    repriceCart(); // promo berjadwal (jam/hari) selalu dihitung ulang
    const pr = pos.promo;
    const subtotal = pos.items.reduce((a, i) => a + i.qty * i.price, 0);
    const afterPromo = subtotal - pr.total;
    const d = String(pos.discount || '').trim();
    let manual = d.endsWith('%') ? afterPromo * Math.min(100, num(d)) / 100 : num(d);
    manual = Math.round(Math.max(0, Math.min(manual, afterPromo)));
    // tukar poin member
    const member = pos.memberId && PT().on ? memberOf(pos.memberId) : null;
    const base = afterPromo - manual;
    const balance = member ? pointsOf(member.id) : 0;
    const pointsMax = member ? Math.max(0, Math.floor(Math.min(balance, (base * PT().maxPct / 100) / PT().value) + 1e-9)) : 0;
    let pointsUsed = Math.max(0, Math.min(Math.floor(num(pos.usePoints)), pointsMax));
    const pointsShort = pointsUsed > 0 && pointsUsed < PT().minRedeem;
    if (pointsShort) pointsUsed = 0;
    const pointsDisc = Math.round(pointsUsed * PT().value);
    const discount = pr.total + manual + pointsDisc;
    const total = subtotal - discount;
    const pointsEarned = member ? pointsEarnFor(total) : 0;
    const received = pos.method === 'Tunai' ? num(pos.received) : total;
    const saved = round2(pos.items.reduce((a, i) => a + Math.max(0, (i.listPrice || i.price) - i.price) * i.qty, 0));
    return { subtotal, discount, manual, promo: pr, member, balance, pointsMax, pointsUsed, pointsShort, pointsDisc, pointsEarned, total, received, change: Math.max(0, received - total), count: pos.items.reduce((a, i) => a + i.qty, 0), saved };
  }

  const stockMsg = (p) => `Stok "${p.name}" tinggal ${fmtNum(available(p))} ${p.unit}` + (heldQty(p.id) ? ` (${fmtNum(heldQty(p.id))} dipesan transaksi ditahan).` : '.');
  function cartAdd(p, qty = 1, unitName) {
    const u = unitDef(p, unitName);
    const line = pos.items.find((i) => i.productId === p.id && (i.unit || p.unit) === u.name);
    if (cartBase(p.id) + qty * u.factor > available(p)) return toast(stockMsg(p), 'error');
    if (line) line.qty += qty;
    else pos.items.push({ productId: p.id, qty, unit: u.name, factor: u.factor > 1 ? u.factor : undefined, price: unitPrice(p, u, qty), listPrice: p.sellPrice });
    saveCart();
    if (!line && p.trackExp) {
      const ed = nearestExp(p, posWh());
      if (ed && ed < today()) setTimeout(() => toast(`⚠ ${p.name}: ada stok yang sudah kedaluwarsa (ED ${fmtDate(ed)}). Periksa tanggal di kemasan sebelum dijual.`, 'error'), 0);
    }
    return true;
  }

  /** Cari barang dari input scanner: barcode atau SKU persis. */
  /** Cari dari kode: barcode/SKU barang (satuan dasar) atau barcode satuan besar (mis. barcode dus). */
  function findCode(code) {
    const c = code.trim().toLowerCase();
    if (!c) return null;
    const p = state.products.find((x) => (x.barcode && x.barcode.toLowerCase() === c) || x.sku.toLowerCase() === c);
    if (p) return { p, u: unitDef(p) };
    for (const x of state.products) {
      const u = unitsOf(x).find((y) => y.barcode && y.barcode.toLowerCase() === c);
      if (u) return { p: x, u };
    }
    return null;
  }
  const findByCode = (code) => (findCode(code) || {}).p;

  /** Rekap penjualan & uang masuk hari ini. */
  function todaySummary(date, by) {
    const mine = (x) => !by || x.by === by;
    const sales = state.sales.filter((x) => x.date === date && mine(x));
    const income = state.transactions.filter((t) => t.date === date && t.type === 'income' && mine(t));
    const byMethod = {};
    income.filter((t) => t.category === CAT_SALE).forEach((t) => (byMethod[t.method || 'Tunai'] = (byMethod[t.method || 'Tunai'] || 0) + t.amount));
    const items = {};
    sales.forEach((x) => x.items.forEach((i) => { const k = i.name + (fac(i) > 1 ? ' (' + i.unit + ')' : ''); const r = items[k] || (items[k] = { qty: 0, unit: i.unit, total: 0 }); r.qty += i.qty; r.total += i.qty * i.price; }));
    return {
      count: sales.length, omzet: sales.reduce((a, x) => a + x.total, 0), discount: sales.reduce((a, x) => a + (x.discount || 0), 0),
      profit: sales.reduce((a, x) => a + x.total - x.items.reduce((b, i) => b + i.cost * i.qty, 0), 0),
      refunds: state.transactions.filter((t) => t.date === date && t.category === CAT_SALE_RET && mine(t)),
      credit: sales.reduce((a, x) => a + remainingOf(x), 0), byMethod,
      cashIn: income.filter((t) => t.category === CAT_SALE).reduce((a, t) => a + t.amount, 0),
      items: Object.entries(items).sort((a, b) => b[1].total - a[1].total),
    };
  }

  function renderPOS(el) {
    const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))].sort();
    let cat = '';
    el.innerHTML = `
      <div class="pos">
        <div class="pos-left">
          <div class="pos-search">
            <input id="posQ" type="search" placeholder="🔍 Scan barcode atau cari nama / SKU…  (F2)" autocomplete="off">
            ${multiWh() ? `<select id="posWh" title="Lokasi stok kasir">${warehouses().map((w) => `<option value="${w.id}" ${w.id === posWh() ? 'selected' : ''}>📍 ${esc(w.name)}</option>`).join('')}</select>` : ''}
          </div>
          <div class="pos-cats" id="posCats">
            <button class="chip active" data-cat="">Semua</button>${cats.map((c) => `<button class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
          <div class="pos-grid" id="posGrid"></div>
        </div>
        <div class="pos-right">
          <div class="pos-today" id="posToday"></div>
          <div class="pos-cart" id="posCart"></div>
          <div class="pos-bottom" id="posBottom"></div>
        </div>
      </div>`;

    const drawGrid = () => {
      const q = $('#posQ').value.trim().toLowerCase();
      const list = state.products.filter((p) => (!cat || p.category === cat) &&
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode || '').includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name));
      $('#posGrid').innerHTML = list.length ? list.map((p) => {
        const inCart = cartBase(p.id);
        const left = available(p) - inCart;
        return `<button class="pos-item ${left <= 0 ? 'out' : ''}" data-id="${p.id}" ${left <= 0 ? 'disabled' : ''}>
          ${inCart ? `<span class="pos-badge">${fmtNum(inCart)}</span>` : ''}
          <span class="pos-item-name">${esc(p.name)}</span>
          ${promoBadge(p) ? `<span class="pos-item-promo" title="Promo berlaku sekarang">🏷 ${esc(promoBadge(p))}</span>` : ''}
          <span class="pos-item-price">${rupiah(p.sellPrice)}</span>${tiersOf(p).length ? `<span class="pos-item-tier" title="${esc(tierText(p))}">grosir ≥${fmtNum(tiersOf(p)[0].min)}: ${rupiah(tiersOf(p)[0].price)}</span>` : ''}
          <span class="pos-item-stock ${stockAt(p, posWh()) <= p.minStock ? 'text-red' : ''}">${left <= 0 ? (stockAt(p, posWh()) - inCart > 0 ? 'Dipesan (ditahan)' : 'Habis') : 'Stok ' + fmtNum(left) + ' ' + esc(p.unit)}</span>${unitsOf(p).length ? `<span class="pos-units">${unitsOf(p).map((u) => `<span class="unit-chip" data-unit="${esc(u.name)}" title="Tambah 1 ${esc(u.name)} (${fmtNum(u.factor)} ${esc(p.unit)})">+${esc(u.name)}</span>`).join('')}</span>` : ''}
        </button>`;
      }).join('') : `<div class="empty" style="grid-column:1/-1">${state.products.length ? 'Barang tidak ditemukan.' : 'Belum ada barang. Tambahkan di menu Data Barang.'}</div>`;
    };

    const drawToday = () => {
      const t = todaySummary(today());
      $('#posToday').innerHTML = `<div style="white-space:nowrap" title="${t.count} transaksi hari ini"><strong>Hari ini</strong> · ${t.count} trx · ${rupiah(t.omzet)}</div>
        <div style="display:flex;gap:6px">${(() => { const sh = openShift(); return sh ? `<button class="btn btn-sm shift-on" id="shiftBtn" title="Shift ${esc(sh.no)} · laci, tutup shift">🟢 Shift ${timeOfIso(sh.openAt)}</button>` : `<button class="btn btn-sm ${state.settings.requireShift ? 'btn-primary' : ''}" id="shiftBtn" title="Buka shift & modal laci">▶ Buka Shift</button>`; })()}<button class="btn btn-sm ${held.length ? 'btn-held' : ''}" id="heldBtn" title="Transaksi ditahan (F7)">⏸ Ditahan${held.length ? ` <span class="held-count">${held.length}</span>` : ''}</button>
        <button class="btn btn-sm" id="recapBtn" title="Rekap / tutup kasir">📋 Rekap</button></div>`;
      $('#recapBtn').onclick = () => recapModal();
      $('#heldBtn').onclick = () => heldModal();
      $('#shiftBtn').onclick = () => (openShift() ? shiftsModal() : openShiftModal());
    };

    const drawCart = () => {
      const tt = cartTotals();
      $('#posCart').innerHTML = pos.items.length ? pos.items.map((i, idx) => {
        const p = product(i.productId);
        return `<div class="cart-line" data-idx="${idx}">
          <div class="cart-name"><strong>${esc(p ? p.name : '(dihapus)')}</strong><span class="muted">${rupiah(i.price)} / ${p && unitsOf(p).length ? `<select class="unit-sel" title="Satuan">${unitOptions(p, i.unit || p.unit)}</select>` : esc(p ? p.unit : '')}</span>${i.listPrice > i.price ? `<span class="tier-ok">✓ grosir · normal <s>${rupiah(i.listPrice)}</s></span>` : ''}${i.promoDisc ? `<span class="promo-ok">🏷 ${esc(i.promo)} −${rupiah(i.promoDisc)}</span>` : ''}
            ${p && fac(i) === 1 && !i.promoDisc && nextTier(p, i.qty) ? `<span class="tier-tip">+${fmtNum(round2(nextTier(p, i.qty).min - i.qty))} lagi → ${rupiah(nextTier(p, i.qty).price)}/${esc(p.unit)}</span>` : ''}</div>
          <div class="cart-qty"><button class="qbtn" data-dec>−</button><input class="qinput" type="number" min="0" step="any" value="${i.qty}"><button class="qbtn" data-inc>+</button></div>
          <div class="cart-sub">${i.promoDisc ? `<s class="muted" style="font-size:11px">${rupiah(i.qty * i.price)}</s><br>${rupiah(i.qty * i.price - i.promoDisc)}` : rupiah(i.qty * i.price)}</div>
          <button class="icon-btn" data-rm title="Hapus">✕</button>
        </div>`;
      }).join('') : '<div class="empty">🛒 Keranjang kosong<br><span style="font-size:12px">Klik barang atau scan barcode untuk menambahkan.</span></div>';

      const quick = [...new Set([tt.total, Math.ceil(tt.total / 5000) * 5000, Math.ceil(tt.total / 10000) * 10000, Math.ceil(tt.total / 50000) * 50000, Math.ceil(tt.total / 100000) * 100000])]
        .filter((v) => v >= tt.total && v > 0).slice(0, 4);
      const ready = pos.items.length && (pos.method !== 'Tunai' || tt.received >= tt.total);
      $('#posBottom').innerHTML = `
        <div class="pos-row"><span>Subtotal (${fmtNum(tt.count)} item)</span><span>${rupiah(tt.subtotal)}</span></div>
        ${tt.saved ? `<div class="pos-row text-green" style="font-size:12px"><span>Hemat harga grosir</span><span>${rupiah(tt.saved)}</span></div>` : ''}
        ${tt.promo.list.map((x) => `<div class="pos-row promo-row"><span>🏷 ${esc(x.name)}</span><span>− ${rupiah(x.amount)}</span></div>`).join('')}
        ${tt.promo.next && pos.items.length ? `<div class="promo-next">Belanja <strong>${rupiah(tt.promo.next.gap)}</strong> lagi → ${esc(tt.promo.next.rule)}</div>` : ''}
        <div class="pos-row"><label for="posDisc" style="margin:0">Diskon <span class="muted">(Rp atau %)</span></label><span style="display:flex;gap:6px">${state.promos.some((x) => x.code && x.active) ? `<input id="posCode" value="${esc(pos.code)}" placeholder="Kode promo" style="width:110px;text-transform:uppercase" title="Kode voucher promo">` : ''}<input id="posDisc" value="${esc(pos.discount)}" placeholder="0" style="width:90px;text-align:right"></span></div>
        ${pos.code && !state.promos.some((x) => x.code && x.code === pos.code.trim().toUpperCase() && promoLive(x)) ? '<div class="pos-row text-red" style="font-size:12px"><span>Kode promo tidak berlaku</span><span></span></div>' : ''}
        ${tt.manual ? `<div class="pos-row muted"><span></span><span>− ${rupiah(tt.manual)}</span></div>` : ''}
        ${PT().on ? (tt.member ? `<div class="pos-member">
            <div class="pm-head"><span>👑 <strong>${esc(tt.member.name)}</strong> <span class="muted">${esc(tt.member.code)}</span></span><span>${fmtNum(tt.balance)} poin <button class="icon-btn" id="pmRemove" title="Lepas member">✕</button></span></div>
            ${tt.balance >= PT().minRedeem ? `<div class="pm-redeem"><label for="pmUse" style="margin:0">Tukar poin <span class="muted">(maks ${fmtNum(tt.pointsMax)})</span></label><span style="display:flex;gap:4px"><input id="pmUse" type="number" min="0" max="${tt.pointsMax}" step="1" value="${esc(pos.usePoints)}" placeholder="0" style="width:80px;text-align:right"><button class="btn btn-sm" id="pmMax" ${tt.pointsMax >= PT().minRedeem ? '' : 'disabled'}>Maks</button></span></div>` : `<div class="muted" style="font-size:12px">Poin bisa ditukar mulai ${fmtNum(PT().minRedeem)} poin.</div>`}
            ${tt.pointsShort ? `<div class="text-red" style="font-size:12px">Minimal tukar ${fmtNum(PT().minRedeem)} poin.</div>` : ''}
            ${tt.pointsDisc ? `<div class="pos-row promo-row"><span>Tukar ${fmtNum(tt.pointsUsed)} poin</span><span>− ${rupiah(tt.pointsDisc)}</span></div>` : ''}
            <div class="muted" style="font-size:12px">Dapat <strong>+${fmtNum(tt.pointsEarned)} poin</strong> dari transaksi ini</div>
          </div>` : `<div class="pos-member-find"><input id="pmFind" placeholder="👑 No. member / WA (Enter)" list="memberList" autocomplete="off"><datalist id="memberList">${state.members.filter((m) => m.active !== false).map((m) => `<option value="${esc(m.code)}">${esc(m.name)}${m.phone ? ' · ' + esc(fmtPhone(m.phone)) : ''}</option>`).join('')}</datalist><button class="btn btn-sm" id="pmNew" title="Daftarkan member baru">+ Daftar</button></div>`) : ''}
        <div class="pos-row pos-total"><span>TOTAL</span><span>${rupiah(tt.total)}</span></div>
        <div class="pos-methods">${['Tunai', 'QRIS', 'Transfer', 'Kartu'].map((m) => `<button class="chip ${pos.method === m ? 'active' : ''}" data-method="${m}">${m}</button>`).join('')}</div>
        ${pos.method === 'Tunai' ? `
          <div class="pos-row"><label for="posCash" style="margin:0">Uang diterima <span class="muted">(F4)</span></label><input id="posCash" type="number" min="0" step="any" value="${esc(pos.received)}" placeholder="0" style="width:140px;text-align:right"></div>
          <div class="pos-quick">${quick.map((v) => `<button class="btn btn-sm" data-cash="${v}">${v === tt.total ? 'Uang pas' : rupiah(v)}</button>`).join('')}</div>
          <div class="pos-row pos-change"><span>Kembalian</span><span class="${tt.received && tt.received < tt.total ? 'text-red' : 'text-green'}">${tt.received && tt.received < tt.total ? 'kurang ' + rupiah(tt.total - tt.received) : rupiah(tt.change)}</span></div>` : ''}
        <input id="posParty" value="${esc(pos.party)}" placeholder="Nama pelanggan (opsional)" list="partyList" autocomplete="off" style="margin-top:8px">${partyDatalist('sale')}
        <div class="pos-actions">
          <button class="btn" id="posClear" ${pos.items.length ? '' : 'disabled'}>Batal</button>
          <button class="btn" id="posHold" ${pos.items.length ? '' : 'disabled'} title="Tahan transaksi (F8)">⏸ Tahan</button>
          <button class="btn btn-primary pos-paybtn" id="posPay" ${ready ? '' : 'disabled'}>💳 Bayar ${rupiah(tt.total)} <span style="opacity:.7;font-size:12px">(F9)</span></button>
        </div>`;
      bindBottom();
    };

    const refresh = (focusId) => {
      drawCart(); drawGrid();
      if (focusId && $('#' + focusId)) { const f = $('#' + focusId); f.focus(); const v = f.value; f.value = ''; f.value = v; }
    };

    function bindBottom() {
      $('#posDisc').oninput = (e) => { pos.discount = e.target.value; saveCart(); refresh('posDisc'); };
      if ($('#posCode')) $('#posCode').oninput = (e) => { pos.code = e.target.value; saveCart(); refresh('posCode'); };
      $('#posParty').oninput = (e) => { pos.party = e.target.value; saveCart(); };
      const attach = (m) => { pos.memberId = m.id; pos.usePoints = ''; if (!pos.party.trim()) pos.party = m.name; saveCart(); refresh(); toast(`Member ${m.name}: ${fmtNum(pointsOf(m.id))} poin`); };
      if ($('#pmFind')) {
        const find = () => { const v = $('#pmFind').value; const m = findMember(v); if (!m) return toast(v.trim() ? 'Member tidak ditemukan.' : 'Ketik no. kartu atau no. WA member.', 'error'); attach(m); };
        $('#pmFind').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } };
        $('#pmFind').onchange = () => { if (findMember($('#pmFind').value)) find(); };
        $('#pmNew').onclick = () => memberForm();
      }
      if ($('#pmRemove')) $('#pmRemove').onclick = () => { const m = memberOf(pos.memberId); if (m && pos.party === m.name) pos.party = ''; pos.memberId = ''; pos.usePoints = ''; saveCart(); refresh(); };
      if ($('#pmUse')) $('#pmUse').oninput = (e) => { pos.usePoints = e.target.value; saveCart(); refresh('pmUse'); };
      if ($('#pmMax')) $('#pmMax').onclick = () => { pos.usePoints = String(cartTotals().pointsMax); saveCart(); refresh(); };
      if ($('#posCash')) $('#posCash').oninput = (e) => { pos.received = e.target.value; saveCart(); refresh('posCash'); };
      $$('[data-method]', el).forEach((b) => (b.onclick = () => { pos.method = b.dataset.method; saveCart(); refresh(); }));
      $$('[data-cash]', el).forEach((b) => (b.onclick = () => { pos.received = b.dataset.cash; saveCart(); refresh(); $('#posPay').focus(); }));
      $('#posHold').onclick = () => holdModal();
      $('#posClear').onclick = () => { if (confirm('Kosongkan keranjang?')) { resetCart(); refresh(); $('#posQ').focus(); } };
      $('#posPay').onclick = pay;
    }

    function pay() {
      const tt = cartTotals();
      if (!pos.items.length) return;
      if (state.settings.requireShift && !openShift()) { toast('Buka shift dulu sebelum menerima pembayaran.', 'error'); return openShiftModal(); }
      if (pos.method === 'Tunai' && tt.received < tt.total) { toast('Uang diterima kurang dari total.', 'error'); return $('#posCash') && $('#posCash').focus(); }
      const items = pos.items.filter((i) => i.qty > 0);
      const problem = stockProblem(items, posWh());
      if (problem) return toast(problem, 'error');
      const inv = commitInvoice('sale', {
        date: today(), party: pos.party.trim(), items, discount: tt.discount, method: pos.method, credit: false, warehouseId: posWh(),
        extra: Object.assign({ pos: true, cash: { received: tt.received, change: tt.change } }, tt.promo.list.length ? { promos: tt.promo.list, promoDisc: tt.promo.total } : {},
          tt.member ? { memberId: tt.member.id, pointsUsed: tt.pointsUsed, pointsDisc: tt.pointsDisc, pointsEarned: tt.pointsEarned } : {}),
      });
      bookInvoicePoints(inv);
      save();
      resetCart();
      refresh();
      drawToday();
      receiptModal(inv);
      if (state.settings.autoPrintReceipt) printReceipt(receiptHTML(inv));
    }

    $('#posQ').addEventListener('input', drawGrid);
    if ($('#posWh')) $('#posWh').onchange = (e) => {
      if (pos.items.length) { e.target.value = posWh(); return toast('Selesaikan, tahan, atau batalkan keranjang dulu sebelum ganti lokasi.', 'error'); }
      state.settings.posWarehouse = e.target.value; save(); refresh(); toast('Lokasi kasir: ' + whName(e.target.value));
    };
    $('#posQ').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = e.target.value;
      const hit = findCode(v);
      let p = hit && hit.p;
      if (!p) {
        const q = v.trim().toLowerCase();
        const matches = state.products.filter((x) => q && (x.name.toLowerCase().includes(q) || x.sku.toLowerCase().includes(q)));
        if (matches.length === 1) p = matches[0];
      }
      if (!p) return toast(v.trim() ? `Barang "${v.trim()}" tidak ditemukan.` : 'Ketik atau scan kode barang.', 'error');
      if (cartAdd(p, 1, hit && hit.p === p ? hit.u.name : undefined)) { e.target.value = ''; refresh(); e.target.focus(); }
    });
    $('#posGrid').onclick = (e) => {
      const b = e.target.closest('.pos-item');
      const chip = e.target.closest('[data-unit]');
      if (b && cartAdd(product(b.dataset.id), 1, chip ? chip.dataset.unit : undefined)) refresh();
    };
    $('#posCats').onclick = (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      cat = b.dataset.cat;
      $$('#posCats .chip').forEach((c) => c.classList.toggle('active', c === b));
      drawGrid();
    };
    $('#posCart').addEventListener('click', (e) => {
      const line = e.target.closest('.cart-line');
      if (!line) return;
      const it = pos.items[Number(line.dataset.idx)];
      const p = product(it.productId);
      if (e.target.closest('[data-rm]')) pos.items.splice(Number(line.dataset.idx), 1);
      else if (e.target.closest('[data-inc]')) { if (cartBase(p.id) + fac(it) > available(p)) return toast(stockMsg(p), 'error'); it.qty += 1; }
      else if (e.target.closest('[data-dec]')) { it.qty -= 1; if (it.qty <= 0) pos.items.splice(Number(line.dataset.idx), 1); }
      else return;
      saveCart(); refresh();
    });
    $('#posCart').addEventListener('change', (e) => {
      const lineEl = e.target.closest('.cart-line');
      if (!lineEl) return;
      const idx = Number(lineEl.dataset.idx);
      const it = pos.items[idx];
      const p = product(it.productId);
      if (e.target.classList.contains('unit-sel')) {
        const u = unitDef(p, e.target.value);
        if (cartBase(p.id, it) + it.qty * u.factor > available(p)) { toast(stockMsg(p), 'error'); return refresh(); }
        const same = pos.items.find((x) => x !== it && x.productId === p.id && (x.unit || p.unit) === u.name);
        if (same) { same.qty += it.qty; pos.items.splice(idx, 1); } else it.unit = u.name;
        saveCart(); return refresh();
      }
      if (!e.target.classList.contains('qinput')) return;
      const q = num(e.target.value);
      const max = (available(p) - cartBase(p.id, it)) / fac(it);
      if (q > max) toast(stockMsg(p), 'error');
      it.qty = Math.min(Math.max(0, q), fac(it) > 1 ? Math.floor(max) : max);
      if (it.qty <= 0) pos.items.splice(idx, 1);
      saveCart(); refresh();
    });

    // buang item keranjang yang barangnya sudah dihapus
    pos.items = pos.items.filter((i) => product(i.productId));
    drawToday(); refresh();
    $('#posQ').focus();
    renderPOS.pay = pay;
  }

  /** HTML struk thermal. */
  /** Promo tingkat transaksi (belanja minimal) & diskon manual pada faktur. */
  const trxPromos = (inv) => (inv.promos || []).filter((x) => !inv.items.some((i) => i.promoId === x.id));
  const manualDisc = (inv) => round2((inv.discount || 0) - (inv.promoDisc || 0) - (inv.pointsDisc || 0));
  const savedOf = (inv) => round2(inv.items.reduce((a, i) => a + (i.listPrice > i.price ? (i.listPrice - i.price) * i.qty : 0), 0));
  function receiptHTML(inv, copy) {
    const s = state.settings;
    const w = Number(s.receiptWidth) === 80 ? 80 : 58;
    const row = (l, r, cls = '') => `<div class="r-row ${cls}"><span>${l}</span><span>${r}</span></div>`;
    const n = (v) => Math.round(v).toLocaleString('id-ID');
    const cash = inv.cash || {};
    return `<div class="receipt r${w}">
      ${s.receiptLogo && s.logo ? `<div class="r-center"><img src="${s.logo}" class="r-logo" alt=""></div>` : ''}
      <div class="r-center r-biz">${esc(s.name)}</div>
      ${s.address ? `<div class="r-center">${esc(s.address)}</div>` : ''}
      ${s.phone ? `<div class="r-center">Telp ${esc(s.phone)}</div>` : ''}
      <div class="r-line"></div>
      ${row('No', esc(inv.no))}
      ${row('Tanggal', fmtDate(inv.date) + (inv.time ? ' ' + inv.time : ''))}
      ${inv.by ? row('Kasir', esc(inv.by)) : ''}
      ${inv.party ? row('Pelanggan', esc(inv.party)) : ''}
      ${copy ? '<div class="r-center">*** SALINAN ***</div>' : ''}
      <div class="r-line"></div>
      ${inv.items.map((i) => `<div class="r-item">${esc(i.name)}</div>${row(`&nbsp;&nbsp;${fmtNum(i.qty)}${fac(i) > 1 ? ' ' + esc(i.unit) : ''} x ${n(i.price)}${i.listPrice > i.price ? ' (grosir)' : ''}`, n(i.qty * i.price))}${i.promoDisc ? row(`&nbsp;&nbsp;* ${esc(i.promo)}`, '-' + n(i.promoDisc)) : ''}`).join('')}
      <div class="r-line"></div>
      ${row('Subtotal', n(inv.subtotal))}
      ${savedOf(inv) ? row('Hemat grosir', n(savedOf(inv))) : ''}
      ${trxPromos(inv).map((x) => row(esc(x.name), '-' + n(x.amount))).join('')}
      ${manualDisc(inv) ? row('Diskon', '-' + n(manualDisc(inv))) : ''}
      ${inv.pointsDisc ? row('Tukar ' + fmtNum(inv.pointsUsed) + ' poin', '-' + n(inv.pointsDisc)) : ''}
      ${row('TOTAL', n(inv.total), 'r-total')}
      ${inv.promoDisc ? `<div class="r-center">Anda hemat promo ${n(inv.promoDisc)}</div>` : ''}
      ${inv.method === 'Tempo' ? row('Dibayar', n(paidOf(inv))) + row('Sisa (tempo)', n(remainingOf(inv))) + (inv.dueDate ? row('Jatuh tempo', fmtDate(inv.dueDate)) : '')
        : row(esc(inv.method || 'Tunai'), n(cash.received || inv.total)) + (cash.change ? row('Kembali', n(cash.change)) : '')}
      ${inv.memberId && memberOf(inv.memberId) ? `<div class="r-line"></div>${row('Member', esc(memberOf(inv.memberId).code))}${row('Poin didapat', '+' + fmtNum(inv.pointsEarned || 0))}${inv.pointsUsed ? row('Poin ditukar', '-' + fmtNum(inv.pointsUsed)) : ''}${row('Saldo poin', fmtNum(pointsOf(inv.memberId)))}` : ''}
      <div class="r-line"></div>
      ${(s.receiptFooter || '').split('\n').filter(Boolean).map((l) => `<div class="r-center">${esc(l)}</div>`).join('')}
      <div class="r-feed"></div>
    </div>`;
  }

  /** Teks struk untuk dikirim lewat WhatsApp. */
  function receiptText(inv) {
    const n = (v) => rupiah(v);
    const cash = inv.cash || {};
    return [`*${state.settings.name}*`, `${inv.no} · ${fmtDate(inv.date)}${inv.time ? ' ' + inv.time : ''}`, '',
      ...inv.items.map((i) => `${i.name}\n  ${fmtNum(i.qty)}${fac(i) > 1 ? ' ' + i.unit : ''} x ${n(i.price)}${i.listPrice > i.price ? ' (grosir)' : ''} = ${n(i.qty * i.price)}${i.promoDisc ? `\n  🏷 ${i.promo}: -${n(i.promoDisc)}` : ''}`), '',
      `Subtotal: ${n(inv.subtotal)}`, savedOf(inv) ? `Hemat grosir: ${n(savedOf(inv))}` : '', ...trxPromos(inv).map((x) => `${x.name}: -${n(x.amount)}`), manualDisc(inv) ? `Diskon: -${n(manualDisc(inv))}` : '', inv.pointsDisc ? `Tukar ${fmtNum(inv.pointsUsed)} poin: -${n(inv.pointsDisc)}` : '', `*TOTAL: ${n(inv.total)}*`,
      inv.memberId && memberOf(inv.memberId) ? `👑 Poin +${fmtNum(inv.pointsEarned || 0)} · saldo ${fmtNum(pointsOf(inv.memberId))} poin` : '', inv.promoDisc ? `Hemat promo: ${n(inv.promoDisc)}` : '',
      `${inv.method}: ${n(cash.received || inv.total)}`, cash.change ? `Kembali: ${n(cash.change)}` : '', '',
      ...(state.settings.receiptFooter || '').split('\n')].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim();
  }

  /** Cetak struk: ukuran halaman disesuaikan lebar kertas & panjang isi. */
  function printReceipt(html) {
    const w = Number(state.settings.receiptWidth) === 80 ? 80 : 58;
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;left:-9999px;top:0;width:${w}mm;`;
    probe.innerHTML = html;
    document.body.appendChild(probe);
    const imgs = $$('img', probe);
    const go = () => {
      const mm = Math.ceil(probe.offsetHeight * 25.4 / 96) + 4;
      probe.remove();
      printHTML(html, `@page { size: ${w}mm ${Math.max(mm, 40)}mm; margin: 0; }`);
    };
    // tunggu gambar logo termuat agar tinggi struk akurat
    Promise.all(imgs.map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; })))).then(go);
  }

  function receiptModal(inv) {
    const cash = inv.cash || {};
    openModal('Transaksi Berhasil ✓', `
      <div class="receipt-done">
        <div>
          <div class="muted">Total</div><div class="stat-value">${rupiah(inv.total)}</div>
          ${cash.change ? `<div class="muted mt">Kembalian</div><div class="stat-value text-green" style="font-size:30px">${rupiah(cash.change)}</div>` : ''}
          <div class="muted mt" style="font-size:12px">${esc(inv.no)} · ${esc(inv.method)}</div>
          <div class="mt"><label>Kirim struk via WhatsApp</label>
            <div style="display:flex;gap:6px"><input id="rcPhone" type="tel" value="${esc(phoneOf(inv.party))}" placeholder="08xx…"><button class="btn btn-wa" id="rcWa">📱</button></div></div>
        </div>
        <div class="receipt-preview">${receiptHTML(inv)}</div>
      </div>
      <div class="form-actions"><button class="btn" id="rcNew">Transaksi Baru (Esc)</button><button class="btn btn-primary" id="rcPrint">🧾 Cetak Struk (Enter)</button></div>`,
    (root) => {
      $('#rcPrint', root).onclick = () => printReceipt(receiptHTML(inv));
      $('#rcNew', root).onclick = () => { closeModal(); const q = $('#posQ'); if (q) q.focus(); };
      $('#rcWa', root).onclick = () => {
        const p = normPhone($('#rcPhone', root).value);
        if (!validPhone(p)) return toast('Nomor WhatsApp tidak valid.', 'error');
        if (inv.party) { setPhone(inv.party, p); save(); }
        openWa(p, receiptText(inv));
      };
      setTimeout(() => $('#rcPrint', root).focus(), 0);
    });
  }

  // =========================================================
  // SHIFT KASIR & HITUNG UANG LACI
  // =========================================================
  // Selama shift terbuka, setiap transaksi kas hari itu oleh kasir yang sama ditandai shiftId,
  // sehingga uang tunai yang seharusnya ada di laci bisa dihitung:
  //   modal awal + uang tunai masuk − uang tunai keluar + uang ditambah ke laci − uang diambil dari laci.
  // Uang ditambah/diambil dari laci (setoran ke brankas, tambah uang kembalian) hanya memindahkan uang
  // di dalam kas usaha, jadi tidak dicatat sebagai pemasukan/pengeluaran.
  const CAT_CASH_DIFF = 'Selisih Kas';
  const DENOMS = [['k100000', 100000, 'Rp 100.000'], ['k50000', 50000, 'Rp 50.000'], ['k20000', 20000, 'Rp 20.000'], ['k10000', 10000, 'Rp 10.000'],
    ['k5000', 5000, 'Rp 5.000'], ['k2000', 2000, 'Rp 2.000'], ['k1000', 1000, 'Rp 1.000'], ['c1000', 1000, 'Koin 1.000'], ['c500', 500, 'Koin 500'], ['c200', 200, 'Koin 200'], ['c100', 100, 'Koin 100']];
  const openShift = () => state.shifts.find((s) => !s.closeAt && s.by === who());
  const timeOfIso = (iso) => { const d = new Date(iso); return (isoDate(d) === today() ? '' : fmtDate(isoDate(d)) + ' ') + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2); };

  /** Rincian uang shift (dihitung ulang dari data, untuk shift yang masih terbuka). */
  function shiftCalc(sh) {
    const txs = state.transactions.filter((t) => t.shiftId === sh.id);
    const cash = txs.filter((t) => (t.method || 'Tunai') === 'Tunai');
    const sumOf = (arr) => round2(arr.reduce((a, t) => a + t.amount, 0));
    const c = {
      cashSales: sumOf(cash.filter((t) => t.type === 'income' && t.category === CAT_SALE)),
      cashOtherIn: sumOf(cash.filter((t) => t.type === 'income' && t.category !== CAT_SALE)),
      cashRefunds: sumOf(cash.filter((t) => t.type === 'expense' && t.category === CAT_SALE_RET)),
      cashOtherOut: sumOf(cash.filter((t) => t.type === 'expense' && t.category !== CAT_SALE_RET)),
      movesIn: round2((sh.moves || []).filter((m) => m.type === 'in').reduce((a, m) => a + m.amount, 0)),
      movesOut: round2((sh.moves || []).filter((m) => m.type === 'out').reduce((a, m) => a + m.amount, 0)),
      byMethod: {},
    };
    txs.filter((t) => t.type === 'income').forEach((t) => (c.byMethod[t.method || 'Tunai'] = round2((c.byMethod[t.method || 'Tunai'] || 0) + t.amount)));
    const sales = state.sales.filter((s) => s.shiftId === sh.id);
    c.count = sales.length;
    c.omzet = round2(sales.reduce((a, s) => a + s.total, 0));
    c.credit = round2(sales.reduce((a, s) => a + remainingOf(s), 0));
    c.expected = round2(sh.opening + c.cashSales + c.cashOtherIn - c.cashRefunds - c.cashOtherOut + c.movesIn - c.movesOut);
    return c;
  }
  const shiftNums = (sh) => (sh.closeAt ? sh.calc : shiftCalc(sh));

  function openShiftModal(after) {
    if (openShift()) return toast('Shift Anda masih terbuka.', 'error');
    const lastClosed = state.shifts.filter((s) => s.closeAt).sort((a, b) => b.closeAt.localeCompare(a.closeAt))[0];
    const others = state.shifts.filter((s) => !s.closeAt);
    openModal('Buka Shift Kasir', `
      <form id="sf" class="form-grid">
        <div class="full muted">Kasir: <strong>${esc(who() || 'Kasir')}</strong> · ${fmtDate(today())} ${hhmm(new Date())}${others.length ? `<br>Shift lain yang masih terbuka: ${others.map((s) => esc(s.by || 'Kasir')).join(', ')}` : ''}</div>
        <div class="full"><label>Modal awal di laci (uang kembalian)</label><input name="opening" type="number" min="0" step="any" value="${lastClosed ? lastClosed.leftover || 0 : 0}" required>
          ${lastClosed && lastClosed.leftover ? `<div class="muted" style="font-size:12px">Disisakan dari shift ${esc(lastClosed.no)} (${esc(lastClosed.by || 'Kasir')}): ${rupiah(lastClosed.leftover)}</div>` : ''}</div>
        <div class="full"><label>Catatan <span class="muted">(opsional)</span></label><input name="note" placeholder="mis. shift pagi"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">▶ Buka Shift</button></div>
      </form>`, (root) => {
      $('#sf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        state.counters.shift = (state.counters.shift || 0) + 1;
        const sh = { id: uid(), no: 'SH-' + today().replace(/-/g, '').slice(2) + '-' + pad(state.counters.shift, 3), by: who(), openAt: new Date().toISOString(), opening: Math.max(0, num(fd.opening)), note: fd.note.trim(), moves: [] };
        state.shifts.push(sh);
        logAct('Membuka shift ' + sh.no + ' (modal ' + rupiah(sh.opening) + ')');
        save(); closeModal(); render(); toast('Shift dibuka');
        if (after) after();
      };
    });
  }

  /** Uang ditambah ke / diambil dari laci selama shift. */
  function drawerModal() {
    const sh = openShift();
    if (!sh) return openShiftModal();
    const c = shiftCalc(sh);
    openModal('Laci Kasir · ' + sh.no, `
      <div class="drawer-now"><div><div class="muted">Uang tunai seharusnya di laci</div><div class="stat-value">${rupiah(c.expected)}</div></div>
        <div class="muted" style="font-size:13px">Dibuka ${timeOfIso(sh.openAt)} · modal awal ${rupiah(sh.opening)}</div></div>
      <form id="mf" class="form-grid mt">
        <div><label>Jenis</label><select name="type"><option value="out">Ambil dari laci (setor ke brankas/pemilik)</option><option value="in">Tambah ke laci (uang kembalian)</option></select></div>
        <div><label>Jumlah (Rp)</label><input name="amount" type="number" min="1" step="any" required></div>
        <div class="full"><label>Keterangan</label><input name="note" placeholder="mis. setor ke pemilik, tukar uang kecil" required></div>
        <div class="full muted" style="font-size:12px">Untuk belanja/biaya yang dibayar dari laci, catat sebagai pengeluaran (metode Tunai) di menu Kas &amp; Keuangan; otomatis ikut terhitung di shift ini.</div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Tutup</button><button class="btn btn-primary">Simpan</button></div>
      </form>
      ${(sh.moves || []).length ? `<div class="table-wrap mt"><table><thead><tr><th>Jam</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${sh.moves.map((m) => `<tr><td>${timeOfIso(m.at)}</td><td>${esc(m.note)}${m.by ? ` <span class="muted">· ${esc(m.by)}</span>` : ''}</td><td class="num ${m.type === 'out' ? 'text-red' : 'text-green'}">${m.type === 'out' ? '−' : '+'} ${rupiah(m.amount)}</td></tr>`).join('')}</tbody></table></div>` : ''}`, (root) => {
      $('#mf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const amount = round2(num(fd.amount));
        if (!(amount > 0)) return toast('Isi jumlah uang.', 'error');
        if (fd.type === 'out' && amount > c.expected) return toast(`Uang di laci seharusnya hanya ${rupiah(c.expected)}.`, 'error');
        sh.moves.push({ id: uid(), at: new Date().toISOString(), type: fd.type, amount, note: fd.note.trim(), by: who() });
        logAct((fd.type === 'out' ? 'Mengambil ' : 'Menambah ') + rupiah(amount) + (fd.type === 'out' ? ' dari' : ' ke') + ' laci (' + sh.no + '): ' + fd.note.trim());
        save(); toast('Tercatat'); render(); drawerModal();
      };
    });
  }

  function closeShiftModal(sh) {
    sh = sh || openShift();
    if (!sh) return toast('Tidak ada shift yang terbuka.', 'error');
    const c = shiftCalc(sh);
    const r = (l, v, cls = '') => `<div class="report-row ${cls}"><span>${l}</span><span>${v}</span></div>`;
    openModal('Tutup Shift · ' + sh.no, `
      <form id="cf">
        <div class="shift-close">
          <div>
            <h3 style="margin-top:0">Uang tunai seharusnya</h3>
            ${r('Modal awal', rupiah(sh.opening), 'indent')}
            ${r('+ Penjualan tunai', rupiah(c.cashSales), 'indent')}
            ${c.cashOtherIn ? r('+ Penerimaan tunai lain', rupiah(c.cashOtherIn), 'indent') : ''}
            ${c.cashRefunds ? r('− Uang retur ke pelanggan', rupiah(c.cashRefunds), 'indent') : ''}
            ${c.cashOtherOut ? r('− Pengeluaran tunai', rupiah(c.cashOtherOut), 'indent') : ''}
            ${c.movesIn ? r('+ Ditambah ke laci', rupiah(c.movesIn), 'indent') : ''}
            ${c.movesOut ? r('− Diambil dari laci', rupiah(c.movesOut), 'indent') : ''}
            ${r('<strong>Seharusnya di laci</strong>', `<strong>${rupiah(c.expected)}</strong>`, 'total')}
            <div class="muted mt" style="font-size:13px">${fmtNum(c.count)} transaksi · omzet ${rupiah(c.omzet)}${c.credit ? ' · tempo ' + rupiah(c.credit) : ''}</div>
            ${Object.entries(c.byMethod).filter(([m]) => m !== 'Tunai').map(([m, v]) => `<div class="muted" style="font-size:13px">${esc(m)}: <strong>${rupiah(v)}</strong> <span>(cocokkan dengan mesin EDC / aplikasi)</span></div>`).join('')}
          </div>
          <div>
            <h3 style="margin-top:0">Hitung uang di laci</h3>
            <div class="denoms">${DENOMS.map(([k, v, l]) => `<label><span>${l}</span><input type="number" min="0" step="1" name="${k}" placeholder="0" inputmode="numeric"><small data-sub="${k}"></small></label>`).join('')}</div>
            <label class="mt">atau isi total langsung (Rp)</label><input name="direct" type="number" min="0" step="any" placeholder="kosongkan jika menghitung per pecahan">
          </div>
        </div>
        <div class="shift-result" id="shRes"></div>
        <div class="form-grid mt">
          <div><label>Disisakan di laci untuk shift berikutnya</label><input name="leftover" type="number" min="0" step="any" value="${sh.opening}"></div>
          <div><label>Catatan <span class="muted" id="noteReq"></span></label><input name="note" placeholder="mis. kurang karena salah kembalian"></div>
          <div class="full" id="diffOpt" hidden><label style="display:flex;gap:8px;align-items:center;color:var(--text);margin:0"><input type="checkbox" name="book" checked style="width:auto"> Catat selisih ke Kas &amp; Keuangan (kategori "${CAT_CASH_DIFF}") agar saldo kas sesuai uang yang ada</label></div>
        </div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">■ Tutup Shift &amp; Cetak</button></div>
      </form>`, (root) => {
      const f = $('#cf', root);
      let counted = 0, diff = 0;
      const upd = () => {
        const fd = new FormData(f);
        let sum = 0;
        DENOMS.forEach(([k, v]) => { const q = Math.max(0, Math.floor(num(fd.get(k)))); sum += q * v; $(`[data-sub="${k}"]`, root).textContent = q ? rupiah(q * v) : ''; });
        const direct = String(fd.get('direct') || '').trim();
        counted = round2(direct !== '' ? num(direct) : sum);
        diff = round2(counted - c.expected);
        const st = diff === 0 ? ['Pas ✓', 'ok'] : diff > 0 ? ['Lebih ' + rupiah(diff), 'over'] : ['Kurang ' + rupiah(-diff), 'short'];
        $('#shRes', root).innerHTML = `<div><span class="muted">Dihitung</span><strong>${rupiah(counted)}</strong></div><div><span class="muted">Seharusnya</span><strong>${rupiah(c.expected)}</strong></div><div class="res-${st[1]}"><span class="muted">Selisih</span><strong>${st[0]}</strong></div>
          <div><span class="muted">Disetor (dihitung − disisakan)</span><strong>${rupiah(Math.max(0, counted - num(fd.get('leftover'))))}</strong></div>`;
        $('#diffOpt', root).hidden = diff === 0;
        $('#noteReq', root).textContent = diff ? '(wajib karena ada selisih)' : '(opsional)';
      };
      f.addEventListener('input', upd);
      upd();
      f.onsubmit = (e) => {
        e.preventDefault();
        upd();
        const fd = Object.fromEntries(new FormData(f));
        const hasCount = DENOMS.some(([k]) => num(fd[k]) > 0) || String(fd.direct).trim() !== '';
        if (!hasCount && c.expected > 0 && !confirm('Uang di laci belum dihitung (Rp 0). Tetap tutup shift dengan hasil hitung Rp 0?')) return;
        if (diff && !fd.note.trim()) return toast('Isi catatan penyebab selisih.', 'error');
        const leftover = round2(Math.max(0, num(fd.leftover)));
        if (leftover > counted) return toast('Uang yang disisakan melebihi uang yang dihitung.', 'error');
        const denoms = {};
        DENOMS.forEach(([k]) => { const q = Math.floor(num(fd[k])); if (q > 0) denoms[k] = q; });
        Object.assign(sh, { closeAt: new Date().toISOString(), closedBy: who(), counted, diff, leftover, deposit: round2(counted - leftover), denoms, closeNote: fd.note.trim(), calc: c });
        if (diff && fd.book) {
          const tx = addTransaction({ date: today(), type: diff > 0 ? 'income' : 'expense', category: CAT_CASH_DIFF, amount: Math.abs(diff), method: 'Tunai', note: `Selisih kas ${sh.no}${sh.by ? ' (' + sh.by + ')' : ''}: ${fd.note.trim()}`, ref: sh.id });
          delete tx.shiftId;
          sh.diffTx = tx.id;
        }
        logAct(`Menutup shift ${sh.no}: dihitung ${rupiah(counted)}, seharusnya ${rupiah(c.expected)}` + (diff ? `, selisih ${diff > 0 ? '+' : '−'}${rupiah(Math.abs(diff))}` : ', pas'));
        save(); closeModal(); render();
        toast('Shift ditutup' + (diff ? ` (selisih ${diff > 0 ? 'lebih' : 'kurang'} ${rupiah(Math.abs(diff))})` : ''));
        printReceipt(shiftReportHTML(sh));
      };
    }, true);
  }

  function shiftReportHTML(sh) {
    const s = state.settings, c = shiftNums(sh);
    const w = Number(s.receiptWidth) === 80 ? 80 : 58;
    const n = (v) => Math.round(v).toLocaleString('id-ID');
    const row = (l, r, cls = '') => `<div class="r-row ${cls}"><span>${l}</span><span>${r}</span></div>`;
    return `<div class="receipt r${w}">
      <div class="r-center r-biz">${esc(s.name)}</div>
      <div class="r-center">LAPORAN SHIFT KASIR</div>
      <div class="r-line"></div>
      ${row('No', esc(sh.no))}${row('Kasir', esc(sh.by || '-'))}
      ${row('Buka', timeOfIso(sh.openAt))}${row('Tutup', sh.closeAt ? timeOfIso(sh.closeAt) : 'masih buka')}
      <div class="r-line"></div>
      ${row('Transaksi', fmtNum(c.count))}${row('Omzet', n(c.omzet), 'r-total')}
      ${c.credit ? row('Tempo (belum dibayar)', n(c.credit)) : ''}
      <div>Uang masuk per metode:</div>
      ${Object.entries(c.byMethod).map(([m, v]) => row('&nbsp;&nbsp;' + esc(m), n(v))).join('') || row('&nbsp;&nbsp;-', '0')}
      <div class="r-line"></div>
      <div>Uang tunai di laci:</div>
      ${row('&nbsp;&nbsp;Modal awal', n(sh.opening))}
      ${row('&nbsp;&nbsp;+ Penjualan tunai', n(c.cashSales))}
      ${c.cashOtherIn ? row('&nbsp;&nbsp;+ Penerimaan lain', n(c.cashOtherIn)) : ''}
      ${c.cashRefunds ? row('&nbsp;&nbsp;− Retur tunai', n(c.cashRefunds)) : ''}
      ${c.cashOtherOut ? row('&nbsp;&nbsp;− Pengeluaran', n(c.cashOtherOut)) : ''}
      ${c.movesIn ? row('&nbsp;&nbsp;+ Ditambah', n(c.movesIn)) : ''}
      ${c.movesOut ? row('&nbsp;&nbsp;− Diambil', n(c.movesOut)) : ''}
      ${row('Seharusnya', n(c.expected), 'r-total')}
      ${sh.closeAt ? row('Dihitung', n(sh.counted), 'r-total') + row('SELISIH', sh.diff === 0 ? 'PAS' : (sh.diff > 0 ? '+' : '-') + n(Math.abs(sh.diff)), 'r-total')
        + row('Disisakan di laci', n(sh.leftover)) + row('Disetor', n(sh.deposit)) : ''}
      ${sh.closeAt && Object.keys(sh.denoms || {}).length ? '<div class="r-line"></div><div>Rincian pecahan:</div>' + DENOMS.filter(([k]) => sh.denoms[k]).map(([k, v, l]) => row('&nbsp;&nbsp;' + l + ' x ' + sh.denoms[k], n(v * sh.denoms[k]))).join('') : ''}
      ${(sh.moves || []).length ? '<div class="r-line"></div><div>Keluar/masuk laci:</div>' + sh.moves.map((m) => row('&nbsp;&nbsp;' + timeOfIso(m.at) + ' ' + esc(m.note), (m.type === 'out' ? '-' : '+') + n(m.amount))).join('') : ''}
      ${sh.closeNote ? `<div class="r-line"></div><div>Catatan: ${esc(sh.closeNote)}</div>` : ''}
      <div class="r-line"></div>
      <div class="r-row"><span>Kasir</span><span>Supervisor</span></div><div style="height:40px"></div><div class="r-row"><span>(________)</span><span>(________)</span></div>
      <div class="r-feed"></div>
    </div>`;
  }

  function shiftsModal() {
    const mineOnly = currentUser() && !can('allRecap');
    const list = state.shifts.filter((s) => !mineOnly || s.by === who()).sort((a, b) => b.openAt.localeCompare(a.openAt)).slice(0, 60);
    const diffBadge = (sh) => !sh.closeAt ? '<span class="badge badge-blue">Buka</span>' : sh.diff === 0 ? '<span class="badge badge-green">Pas</span>'
      : `<span class="badge ${sh.diff > 0 ? 'badge-yellow' : 'badge-red'}">${sh.diff > 0 ? 'Lebih' : 'Kurang'} ${rupiah(Math.abs(sh.diff))}</span>`;
    openModal('Shift Kasir', `<div id="shBox">
      <div class="toolbar">${openShift() ? `<button class="btn" id="shDrawer">💵 Laci</button><button class="btn btn-primary" id="shClose">■ Tutup Shift Saya</button>` : '<button class="btn btn-primary" id="shOpen">▶ Buka Shift</button>'}</div>
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>No</th><th>Kasir</th><th>Buka – Tutup</th><th class="num">Trx</th><th class="num">Omzet</th><th class="num">Seharusnya</th><th class="num">Dihitung</th><th>Selisih</th><th></th></tr></thead>
        <tbody>${list.map((sh) => { const c = shiftNums(sh); return `<tr><td>${esc(sh.no)}</td><td>${esc(sh.by || '-')}</td><td>${timeOfIso(sh.openAt)} – ${sh.closeAt ? timeOfIso(sh.closeAt) : '…'}</td>
          <td class="num">${fmtNum(c.count)}</td><td class="num">${rupiah(c.omzet)}</td><td class="num">${rupiah(c.expected)}</td><td class="num">${sh.closeAt ? rupiah(sh.counted) : '—'}</td><td>${diffBadge(sh)}${sh.closeNote ? `<div class="muted" style="font-size:11px;max-width:180px;white-space:normal">${esc(sh.closeNote)}</div>` : ''}</td>
          <td class="actions">${!sh.closeAt && sh.by !== who() && can('allRecap') ? `<button class="btn btn-sm" data-force="${sh.id}" title="Tutup shift kasir lain">Tutup</button>` : ''}<button class="btn btn-sm" data-print="${sh.id}">🧾 Cetak</button></td></tr>`; }).join('')}</tbody></table></div>`
        : '<div class="empty">Belum ada shift. Buka shift di awal jaga, tutup di akhir jaga untuk menghitung uang laci.</div>'}
      <div class="form-actions"><button class="btn" data-close>Tutup</button></div></div>`, (root) => {
      if ($('#shOpen', root)) $('#shOpen', root).onclick = () => openShiftModal();
      if ($('#shClose', root)) $('#shClose', root).onclick = () => closeShiftModal();
      if ($('#shDrawer', root)) $('#shDrawer', root).onclick = () => drawerModal();
      $('#shBox', root).addEventListener('click', (e) => {
        const b = e.target.closest('[data-print],[data-force]');
        if (!b) return;
        const sh = state.shifts.find((x) => x.id === (b.dataset.print || b.dataset.force));
        if (b.dataset.print) printReceipt(shiftReportHTML(sh));
        else closeShiftModal(sh);
      });
    }, true);
  }

  /** Rekap kasir harian (tutup kasir), bisa dicetak di kertas thermal. */
  function recapModal(date, by) {
    date = date || today();
    // kasir hanya melihat rekap miliknya sendiri; pemilik/admin bisa memilih per kasir
    if (currentUser() && !can('allRecap')) by = who();
    const cashiers = [...new Set(state.sales.filter((x) => x.date === date && x.by).map((x) => x.by))].sort();
    const t = todaySummary(date, by);
    const n = (v) => Math.round(v).toLocaleString('id-ID');
    const w = Number(state.settings.receiptWidth) === 80 ? 80 : 58;
    const row = (l, r, cls = '') => `<div class="r-row ${cls}"><span>${l}</span><span>${r}</span></div>`;
    const now = new Date();
    const html = `<div class="receipt r${w}">
      <div class="r-center r-biz">${esc(state.settings.name)}</div>
      <div class="r-center">REKAP KASIR</div>
      <div class="r-center">${fmtDate(date)} · dicetak ${pad(now.getHours(), 2)}:${pad(now.getMinutes(), 2)}</div>
      ${by ? `<div class="r-center">Kasir: ${esc(by)}</div>` : ''}
      <div class="r-line"></div>
      ${row('Jumlah transaksi', t.count)}
      ${row('Total diskon & promo', n(t.discount))}
      ${row('OMZET', n(t.omzet), 'r-total')}
      ${can('profit') ? row('Laba kotor', n(t.profit)) : ''}
      <div class="r-line"></div>
      <div>Uang masuk penjualan:</div>
      ${Object.entries(t.byMethod).map(([m, v]) => row('&nbsp;&nbsp;' + esc(m), n(v))).join('') || row('&nbsp;&nbsp;-', '0')}
      ${row('Total uang masuk', n(t.cashIn), 'r-total')}
      ${t.credit ? row('Penjualan tempo (belum dibayar)', n(t.credit)) : ''}
      ${t.refunds.length ? '<div class="r-line"></div><div>Uang retur dikembalikan:</div>' + t.refunds.map((x) => row('&nbsp;&nbsp;' + esc(x.method || 'Tunai'), '-' + n(x.amount))).join('') : ''}
      <div class="r-line"></div>
      <div>Barang terjual:</div>
      ${t.items.map(([name, r]) => `<div class="r-item">${esc(name)}</div>${row('&nbsp;&nbsp;' + fmtNum(r.qty) + ' ' + esc(r.unit), n(r.total))}`).join('') || '<div>-</div>'}
      <div class="r-line"></div>
      <div class="r-center">Tanda tangan kasir</div><div style="height:40px"></div><div class="r-center">(______________)</div>
      <div class="r-feed"></div>
    </div>`;
    openModal('Rekap Kasir', `
      <div class="toolbar"><label style="margin:0">Tanggal</label><input type="date" id="rcDate" value="${date}" max="${today()}">
        ${can('allRecap') && (cashiers.length || by) ? `<label style="margin:0">Kasir</label><select id="rcBy"><option value="">Semua kasir</option>${[...new Set([...cashiers, ...(by ? [by] : [])])].map((c) => `<option ${c === by ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}</div>
      <div class="receipt-done">
        <div>
          <div class="muted">Omzet</div><div class="stat-value">${rupiah(t.omzet)}</div>
          <div class="muted mt">Transaksi</div><div class="stat-value">${t.count}</div>
          <div class="muted mt">Uang tunai yang seharusnya ada di laci</div><div class="stat-value text-green">${rupiah((t.byMethod.Tunai || 0) - t.refunds.filter((x) => (x.method || 'Tunai') === 'Tunai').reduce((a, x) => a + x.amount, 0))}</div>
          <div class="muted" style="font-size:12px">Belum termasuk modal awal laci.</div>
        </div>
        <div class="receipt-preview">${html}</div>
      </div>
      <div class="form-actions"><button class="btn" data-close>Tutup</button><button class="btn btn-primary" id="rcPrint">🧾 Cetak Rekap</button></div>`,
    (root) => {
      $('#rcDate', root).onchange = (e) => recapModal(e.target.value || today(), by);
      if ($('#rcBy', root)) $('#rcBy', root).onchange = (e) => recapModal(date, e.target.value);
      $('#rcPrint', root).onclick = () => printReceipt(html);
    });
  }

  // =========================================================
  // PIUTANG & UTANG
  // =========================================================
  function renderDebts(el, kind) {
    const isRec = kind === 'receivable';
    const partyLabel = isRec ? 'Pelanggan' : 'Pemasok / Kreditur';
    const t = today();
    const open = openDocs(kind);
    const sum = (arr) => arr.reduce((a, x) => a + remainingOf(x.d), 0);
    const overdue = open.filter((x) => x.d.dueDate && x.d.dueDate < t);
    const soon = open.filter((x) => x.d.dueDate && x.d.dueDate >= t && daysBetween(t, x.d.dueDate) <= 7);

    // umur piutang/utang (aging)
    const buckets = [['Belum jatuh tempo', 0], ['Terlambat 1–30 hari', 0], ['Terlambat 31–60 hari', 0], ['Terlambat > 60 hari', 0]];
    open.forEach((x) => {
      const late = x.d.dueDate ? daysBetween(x.d.dueDate, t) : 0;
      const i = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : 3;
      buckets[i][1] += remainingOf(x.d);
    });
    const total = sum(open);

    // rekap per pihak
    const byParty = {};
    open.forEach((x) => {
      const k = x.d.party || '(tanpa nama)';
      const r = byParty[k] || (byParty[k] = { n: 0, rem: 0, late: 0 });
      r.n++; r.rem += remainingOf(x.d);
      if (x.d.dueDate && x.d.dueDate < t) r.late += remainingOf(x.d);
    });
    const parties = Object.entries(byParty).sort((a, b) => b[1].rem - a[1].rem);

    el.innerHTML = `
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Total ${isRec ? 'Piutang' : 'Utang'} Belum Lunas</div><div class="stat-value">${rupiah(total)}</div><div class="stat-sub">${open.length} dokumen</div></div>
        <div class="card"><div class="stat-label">Sudah Jatuh Tempo</div><div class="stat-value ${overdue.length ? 'text-red' : ''}">${rupiah(sum(overdue))}</div><div class="stat-sub">${overdue.length} dokumen terlambat</div></div>
        <div class="card"><div class="stat-label">Jatuh Tempo ≤ 7 Hari</div><div class="stat-value">${rupiah(sum(soon))}</div><div class="stat-sub">${soon.length} dokumen</div></div>
        <div class="card"><div class="stat-label">${isRec ? 'Pelanggan' : 'Pemasok'} Berhutang</div><div class="stat-value">${parties.length}</div><div class="stat-sub">${isRec ? 'yang belum melunasi' : 'yang belum dilunasi'}</div></div>
      </div>

      <div class="grid ${isRec ? 'grid-aging' : 'grid-2'} mt">
        <div class="card"><h3>Umur ${isRec ? 'Piutang' : 'Utang'}</h3>
          ${buckets.map(([lbl, v], i) => `<div class="report-row"><span>${lbl}</span><span class="${i > 0 && v > 0 ? 'text-red' : ''}">${rupiah(v)}</span></div>
            <div style="height:6px;background:#f3f4f6;border-radius:3px;margin:-2px 0 6px"><div style="height:100%;width:${total ? (v / total) * 100 : 0}%;background:${i === 0 ? 'var(--primary)' : 'var(--danger)'};border-radius:3px;opacity:${1 - i * 0.15}"></div></div>`).join('')}
        </div>
        <div class="card"><h3>Rekap per ${isRec ? 'Pelanggan' : 'Pemasok'}</h3>
          <div class="table-wrap"><table>
            <thead><tr><th>${partyLabel}</th><th class="num">Dok.</th><th class="num">Sisa</th><th class="num">Terlambat</th>${isRec ? '<th>Batas Kredit</th><th></th>' : ''}</tr></thead>
            <tbody>${parties.length ? parties.slice(0, 8).map(([k, r]) => `<tr><td>${esc(k)}</td><td class="num">${r.n}</td><td class="num">${rupiah(r.rem)}</td><td class="num ${r.late ? 'text-red' : 'muted'}">${r.late ? rupiah(r.late) : '-'}</td>${isRec ? `<td>${limitBar(r.rem, creditLimitOf(k))}</td><td><button class="btn btn-sm" data-letter="${esc(k)}" title="Cetak surat tagihan">🖨</button></td>` : ''}</tr>`).join('')
              : `<tr><td colspan="6" class="empty">Tidak ada ${isRec ? 'piutang' : 'utang'} berjalan 👍</td></tr>`}</tbody>
          </table></div>
        </div>
      </div>

      <div class="toolbar mt">
        <input type="search" id="q" placeholder="Cari no. / ${isRec ? 'pelanggan' : 'pemasok'}...">
        <select id="sf"><option value="open">Belum lunas</option><option value="late">Jatuh tempo</option><option value="paid">Lunas</option><option value="">Semua</option></select>
        <select id="srcf"><option value="">Semua sumber</option><option value="inv">Dari ${isRec ? 'penjualan' : 'pembelian'}</option><option value="debt">Catatan manual</option></select>
        <span class="spacer"></span>
        ${isRec ? '<button class="btn" id="contactsBtn">👥 Pelanggan &amp; Limit</button><button class="btn" id="bulkLetterBtn">🖨 Surat Tagihan</button><button class="btn btn-wa" id="bulkWaBtn">📱 Kirim Pengingat WA</button>' : ''}
        <button class="btn" id="exportBtn">⬇ Export CSV</button>
        <button class="btn btn-primary" id="addBtn">+ ${isRec ? 'Piutang' : 'Utang'} Lain</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>No.</th><th>Tanggal</th><th>${partyLabel}</th><th>Keterangan</th><th>Jatuh Tempo</th><th class="num">Total</th><th class="num">Dibayar</th><th class="num">Sisa</th><th>Status</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;

    const filtered = () => {
      const q = $('#q').value.toLowerCase(), sf = $('#sf').value, srcf = $('#srcf').value;
      return docsOf(kind).filter(({ src, d }) => {
        const rem = remainingOf(d);
        return (!q || d.no.toLowerCase().includes(q) || (d.party || '').toLowerCase().includes(q)) &&
          (!srcf || (srcf === 'debt' ? src === 'debt' : src !== 'debt')) &&
          (!sf || (sf === 'open' ? rem > 0 : sf === 'paid' ? rem <= 0 : rem > 0 && d.dueDate && d.dueDate < t));
      }).sort((a, b) => ((a.d.dueDate || '9999') + a.d.no).localeCompare((b.d.dueDate || '9999') + b.d.no));
    };
    const draw = () => {
      const list = filtered();
      $('#rows').innerHTML = list.length ? list.map(({ src, d }) => {
        const [st, cls] = statusOf(d);
        const rem = remainingOf(d);
        const late = rem > 0 && d.dueDate ? daysBetween(d.dueDate, t) : 0;
        const desc = src === 'debt' ? d.description : `${d.items.length} barang`;
        return `<tr>
          <td><strong>${esc(d.no)}</strong></td><td>${fmtDate(d.date)}</td><td>${esc(d.party)}</td><td>${esc(desc)}</td>
          <td>${d.dueDate ? fmtDate(d.dueDate) : '-'}${late > 0 ? `<div class="text-red" style="font-size:11px">terlambat ${late} hari</div>` : rem > 0 && d.dueDate && late > -8 ? `<div class="muted" style="font-size:11px">${-late === 0 ? 'hari ini' : -late + ' hari lagi'}</div>` : ''}</td>
          <td class="num">${rupiah(d.total)}</td><td class="num">${rupiah(paidOf(d))}</td><td class="num"><strong>${rem > 0 ? rupiah(rem) : '-'}</strong></td>
          <td><span class="badge ${cls}">${st}</span>${isRec && rem > 0 && lastReminder(d) ? `<div class="muted" style="font-size:11px" title="Pengingat WhatsApp">📱 ${fmtDate(lastReminder(d))}</div>` : ''}</td>
          <td class="actions">${isRec && rem > 0 ? `<button class="btn btn-sm btn-wa" data-wa="${d.id}" title="Ingatkan via WhatsApp">📱 WA</button>` : ''}${rem > 0 ? `<button class="btn btn-sm btn-primary" data-pay="${d.id}">${isRec ? 'Terima' : 'Bayar'}</button>` : ''}<button class="btn btn-sm" data-view="${d.id}">Detail</button></td>
        </tr>`;
      }).join('') : `<tr><td colspan="10" class="empty">Tidak ada data.</td></tr>`;
    };
    draw();
    ['q', 'sf', 'srcf'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => debtForm(kind);
    if (isRec) {
      $('#contactsBtn').onclick = () => contactsModal();
      $('#bulkWaBtn').onclick = () => bulkReminderModal();
      $('#bulkLetterBtn').onclick = () => bulkLetterModal();
      $$('[data-letter]', el).forEach((b) => (b.onclick = () => letterModal(b.dataset.letter)));
    }
    $('#exportBtn').onclick = () => {
      const rows = [['No', 'Tanggal', partyLabel, 'Keterangan', 'Jatuh Tempo', 'Total', 'Dibayar', 'Sisa', 'Status']];
      filtered().forEach(({ src, d }) => rows.push([d.no, d.date, d.party, src === 'debt' ? d.description : d.items.map((i) => i.name).join('; '), d.dueDate || '', d.total, paidOf(d), remainingOf(d), statusOf(d)[0]]));
      downloadFile(isRec ? 'piutang.csv' : 'utang.csv', toCSV(rows), 'text/csv');
    };
    $('#rows').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const x = docsOf(kind).find((o) => o.d.id === (b.dataset.pay || b.dataset.view || b.dataset.wa));
      if (!x) return;
      if (b.dataset.wa) reminderModal(x.d.party, [x.d]);
      else if (b.dataset.pay) payForm(x.src, x.d);
      else if (x.src === 'debt') viewDebt(x.d);
      else viewInvoice(x.src, x.d);
    };
  }

  function partyDatalist(src) {
    const names = new Set(Object.values(state.contacts).map((c) => c.name));
    if (src !== 'purchase') state.sales.forEach((x) => x.party && names.add(x.party));
    if (src !== 'sale') state.purchases.forEach((x) => x.party && names.add(x.party));
    state.debts.forEach((x) => x.party && names.add(x.party));
    return `<datalist id="partyList">${[...names].sort().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
  }

  /** Susun & kirim pesan pengingat ke satu pelanggan. */
  function reminderModal(party, docs, after) {
    openModal('Pengingat WhatsApp — ' + (party || 'Pelanggan'), `
      <form id="wf" class="form-grid">
        <div class="full muted">${docs.length} tagihan · total sisa <strong class="text-red">${rupiah(docs.reduce((a, d) => a + remainingOf(d), 0))}</strong></div>
        <div class="full"><label>No. WhatsApp ${esc(party)}</label><input name="phone" type="tel" value="${esc(phoneOf(party))}" placeholder="08xx atau +62..." required></div>
        <div class="full"><label>Pesan (bisa diubah sebelum dikirim)</label><textarea name="text" rows="12">${esc(reminderText(party, docs))}</textarea></div>
        <div class="full muted" style="font-size:12px">WhatsApp akan terbuka dengan pesan ini; tekan <strong>Kirim</strong> di WhatsApp untuk mengirimkannya. Nomor akan disimpan untuk pengingat berikutnya.</div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-wa">📱 Buka WhatsApp</button></div>
      </form>`, (root) => {
      $('#wf', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const phone = normPhone(fd.phone);
        if (!validPhone(phone)) return toast('Nomor WhatsApp tidak valid.', 'error');
        setPhone(party, phone);
        markReminded(docs);
        save();
        openWa(phone, fd.text);
        render();
        toast('Pengingat dibuka di WhatsApp');
        if (after) after(); else closeModal();
      };
    });
  }

  /** Daftar pelanggan yang perlu diingatkan, satu pesan per pelanggan. */
  function bulkReminderModal(filter = 'late') {
    const t = today();
    const pick = (d) => filter === 'all' || (d.dueDate && (filter === 'late' ? d.dueDate < t : daysBetween(t, d.dueDate) <= Number(filter)));
    const groups = {};
    openDocs('receivable').filter((x) => pick(x.d)).forEach(({ d }) => {
      const k = contactKey(d.party) || '(tanpa nama)';
      (groups[k] = groups[k] || { party: d.party, docs: [] }).docs.push(d);
    });
    const list = Object.values(groups).sort((a, b) => b.docs.reduce((s, d) => s + remainingOf(d), 0) - a.docs.reduce((s, d) => s + remainingOf(d), 0));
    openModal('Kirim Pengingat Jatuh Tempo', `
      <div class="toolbar">
        <label style="margin:0">Tampilkan</label>
        <select id="wfFilter">
          <option value="late">Sudah jatuh tempo</option><option value="3">Jatuh tempo ≤ 3 hari (termasuk terlambat)</option>
          <option value="7">Jatuh tempo ≤ 7 hari (termasuk terlambat)</option><option value="all">Semua yang belum lunas</option>
        </select>
      </div>
      <p class="muted" style="margin-top:0">Satu pesan per pelanggan berisi semua tagihannya. Klik <strong>Kirim</strong> satu per satu; WhatsApp akan terbuka di tab baru.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Pelanggan</th><th>No. WhatsApp</th><th class="num">Tagihan</th><th class="num">Total Sisa</th><th>Terakhir Diingatkan</th><th></th></tr></thead>
        <tbody>${list.length ? list.map((g, i) => {
          const last = g.docs.map(lastReminder).sort().pop();
          return `<tr data-i="${i}"><td><strong>${esc(g.party)}</strong></td>
            <td><input class="wphone" type="tel" value="${esc(phoneOf(g.party))}" placeholder="08xx..." style="width:150px"></td>
            <td class="num">${g.docs.length}</td><td class="num">${rupiah(g.docs.reduce((a, d) => a + remainingOf(d), 0))}</td>
            <td>${last ? fmtDate(last) + (last === t ? ' <span class="badge badge-green">hari ini</span>' : '') : '<span class="muted">belum pernah</span>'}</td>
            <td class="actions"><button class="btn btn-sm" data-edit="${i}">Ubah pesan</button><button class="btn btn-sm btn-wa" data-send="${i}">📱 Kirim</button></td></tr>`;
        }).join('') : '<tr><td colspan="6" class="empty">Tidak ada tagihan yang perlu diingatkan 👍</td></tr>'}</tbody>
      </table></div>
      <div class="form-actions"><button class="btn" data-close>Selesai</button></div>`, (root) => {
      $('#wfFilter', root).value = filter;
      $('#wfFilter', root).onchange = (e) => bulkReminderModal(e.target.value);
      root.querySelector('tbody').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const tr = b.closest('tr');
        const g = list[Number(tr.dataset.i)];
        const phoneVal = $('.wphone', tr).value;
        if (phoneVal) setPhone(g.party, phoneVal);
        if (b.dataset.edit) return reminderModal(g.party, g.docs, () => bulkReminderModal(filter));
        const phone = normPhone(phoneVal);
        if (!validPhone(phone)) return toast('Isi nomor WhatsApp ' + g.party + ' dulu.', 'error');
        markReminded(g.docs);
        save();
        openWa(phone, reminderText(g.party, g.docs));
        b.textContent = '✓ Terkirim';
        b.classList.remove('btn-wa');
        render();
      };
    }, true);
  }

  function contactsModal() {
    const names = new Set(Object.values(state.contacts).map((c) => c.name));
    openDocs('receivable').forEach(({ d }) => d.party && names.add(d.party));
    state.sales.forEach((x) => x.party && names.add(x.party));
    const rows = [...names].sort((a, b) => a.localeCompare(b));
    const def = num(state.settings.defaultCreditLimit);
    openModal('Pelanggan, WhatsApp & Batas Kredit', `
      <p class="muted" style="margin-top:0">Batas kredit = maksimal total piutang yang boleh berjalan untuk pelanggan tersebut.
        Kosongkan untuk memakai batas default (${def > 0 ? rupiah(def) : 'tanpa batas'}), isi <strong>0</strong> jika pelanggan tidak boleh membeli tempo.
        Batas default dan kebijakannya diatur di <a href="#pengaturan">Pengaturan</a>.</p>
      <form id="cf">
        <div class="table-wrap"><table>
          <thead><tr><th>Nama</th><th>No. WhatsApp</th><th>Batas Kredit (Rp)</th><th class="num">Piutang Berjalan</th><th>Pemakaian</th></tr></thead>
          <tbody>${rows.length ? rows.map((n) => {
            const own = customLimitOf(n);
            return `<tr data-name="${esc(n)}"><td>${esc(n)}</td>
              <td><input type="tel" class="cphone" value="${esc(phoneOf(n))}" placeholder="belum diisi" style="width:150px"></td>
              <td><input type="number" min="0" step="any" class="climit" value="${own === null ? '' : own}" placeholder="${def > 0 ? 'default ' + fmtNum(def) : 'tanpa batas'}" style="width:150px"></td>
              <td class="num">${creditUsed(n) ? rupiah(creditUsed(n)) : '<span class="muted">-</span>'}</td>
              <td>${limitBar(creditUsed(n), creditLimitOf(n))}</td></tr>`;
          }).join('') : '<tr><td colspan="5" class="empty">Belum ada pelanggan.</td></tr>'}</tbody>
        </table></div>
        <div class="form-grid mt" style="grid-template-columns:2fr 1.5fr 1.5fr">
          <div><label>Tambah pelanggan</label><input id="newName"></div>
          <div><label>No. WhatsApp</label><input id="newPhone" type="tel"></div>
          <div><label>Batas Kredit (Rp)</label><input id="newLimit" type="number" min="0" step="any" placeholder="kosong = default"></div>
        </div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#cf', root).onsubmit = (e) => {
        e.preventDefault();
        const entries = $$('tr[data-name]', root).map((tr) => [tr.dataset.name, $('.cphone', tr).value, $('.climit', tr).value]);
        const nn = $('#newName', root).value.trim();
        if (nn) entries.push([nn, $('#newPhone', root).value, $('#newLimit', root).value]);
        const bad = entries.find(([, ph]) => ph.trim() && !validPhone(normPhone(ph)));
        if (bad) return toast('Nomor WhatsApp untuk "' + bad[0] + '" tidak valid.', 'error');
        entries.forEach(([n, ph, lim]) => {
          const k = contactKey(n);
          if (ph.trim()) setPhone(n, ph);
          else if (state.contacts[k]) state.contacts[k].phone = '';
          setCreditLimit(n, lim.trim());
          if (nn === n && !ph.trim() && lim.trim() === '' && !state.contacts[k]) state.contacts[k] = { name: n, phone: '' };
        });
        save(); closeModal(); render(); toast('Data pelanggan disimpan');
      };
    }, true);
  }

  /** Ringkasan piutang & utang yang jatuh tempo, dikirim ke WhatsApp pemilik. */
  function ownerSummaryText(days = 7) {
    const t = today();
    const sect = (kind, title) => {
      const docs = openDocs(kind).map((x) => x.d).filter((d) => d.dueDate && daysBetween(t, d.dueDate) <= days)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      if (!docs.length) return `*${title}:* tidak ada ✅`;
      const total = docs.reduce((a, d) => a + remainingOf(d), 0);
      return `*${title}* (${docs.length}, total ${rupiah(total)}):\n` +
        docs.map((d) => `• ${d.no} ${d.party ? '— ' + d.party : ''}: ${rupiah(remainingOf(d))}, ${dueText(d)}`).join('\n');
    };
    return [`📅 *Ringkasan Jatuh Tempo — ${state.settings.name}*`, fmtDate(t), '',
      sect('receivable', 'Piutang yang perlu ditagih'), '', sect('payable', 'Utang yang perlu dibayar'), '',
      `Total piutang berjalan: ${rupiah(outstanding('receivable'))}`, `Total utang berjalan: ${rupiah(outstanding('payable'))}`].join('\n');
  }

  function ownerSummary() {
    const phone = normPhone(state.settings.ownerWa || state.settings.phone);
    openModal('Kirim Ringkasan Jatuh Tempo ke WhatsApp Saya', `
      <form id="of" class="form-grid">
        <div class="full"><label>No. WhatsApp Anda</label><input name="phone" type="tel" value="${esc(phone)}" placeholder="08xx..." required></div>
        <div class="full"><label>Pesan</label><textarea name="text" rows="14">${esc(ownerSummaryText())}</textarea></div>
        <div class="full muted" style="font-size:12px">Berisi piutang & utang yang terlambat atau jatuh tempo dalam 7 hari. Cocok sebagai catatan harian untuk diri sendiri atau dikirim ke rekan bisnis.</div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-wa">📱 Buka WhatsApp</button></div>
      </form>`, (root) => {
      $('#of', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const p = normPhone(fd.phone);
        if (!validPhone(p)) return toast('Nomor WhatsApp tidak valid.', 'error');
        state.settings.ownerWa = p;
        save(); openWa(p, fd.text); closeModal();
      };
    });
  }

  // =========================================================
  // SURAT TAGIHAN
  // =========================================================
  const LETTER_LEVELS = {
    1: {
      label: 'Surat Tagihan', perihal: 'Tagihan Pembayaran',
      open: (c) => `Bersama surat ini kami sampaikan rincian tagihan atas transaksi ${c.nama} dengan ${c.bisnis} yang hingga tanggal ${c.tanggal} belum kami terima pelunasannya, dengan rincian sebagai berikut:`,
      close: '',
    },
    2: {
      label: 'Pengingat Kedua', perihal: 'Pengingat Kedua Tagihan Pembayaran',
      open: (c) => `Menindaklanjuti tagihan yang telah kami sampaikan sebelumnya, kami mencatat bahwa hingga tanggal ${c.tanggal} masih terdapat kewajiban pembayaran ${c.nama} kepada ${c.bisnis} yang belum diselesaikan, dengan rincian sebagai berikut:`,
      close: '',
    },
    3: {
      label: 'Peringatan Terakhir', perihal: 'Peringatan Terakhir Pelunasan Tagihan',
      open: (c) => `Meskipun kami telah beberapa kali menyampaikan pemberitahuan, hingga tanggal ${c.tanggal} kewajiban pembayaran ${c.nama} kepada ${c.bisnis} berikut belum juga diselesaikan:`,
      close: 'Apabila hingga batas waktu tersebut belum ada pelunasan atau konfirmasi, dengan berat hati kami akan menghentikan sementara fasilitas pembelian secara tempo sampai seluruh kewajiban diselesaikan.',
    },
  };
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const longDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  /** Angka ke kata (Bahasa Indonesia), untuk "terbilang". */
  function terbilang(n) {
    n = Math.floor(Math.abs(n));
    const w = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    const f = (x) => {
      if (x < 12) return w[x];
      if (x < 20) return f(x - 10) + ' belas';
      if (x < 100) return f(Math.floor(x / 10)) + ' puluh ' + f(x % 10);
      if (x < 200) return 'seratus ' + f(x - 100);
      if (x < 1000) return f(Math.floor(x / 100)) + ' ratus ' + f(x % 100);
      if (x < 2000) return 'seribu ' + f(x - 1000);
      if (x < 1e6) return f(Math.floor(x / 1000)) + ' ribu ' + f(x % 1000);
      if (x < 1e9) return f(Math.floor(x / 1e6)) + ' juta ' + f(x % 1e6);
      if (x < 1e12) return f(Math.floor(x / 1e9)) + ' miliar ' + f(x % 1e9);
      return f(Math.floor(x / 1e12)) + ' triliun ' + f(x % 1e12);
    };
    const r = n === 0 ? 'nol' : f(n).replace(/\s+/g, ' ').trim();
    return r.charAt(0).toUpperCase() + r.slice(1) + ' rupiah';
  }

  const addressOf = (name) => (state.contacts[contactKey(name)] || {}).address || '';
  function setAddress(name, address) {
    const k = contactKey(name);
    if (!k) return;
    const c = state.contacts[k] || (state.contacts[k] = { name: name.trim(), phone: '' });
    c.address = address.trim();
    if (!c.phone && c.creditLimit === undefined && !c.address) delete state.contacts[k];
  }
  const lettersOf = (name) => state.letters.filter((l) => contactKey(l.party) === contactKey(name));
  /** Tingkat surat yang disarankan: naik satu dari surat terakhir (maks. 3) jika masih ada tagihan terlambat. */
  function suggestedLevel(name) {
    const prev = lettersOf(name);
    if (!prev.length) return 1;
    return Math.min(3, prev[prev.length - 1].level + 1);
  }
  function nextLetterNo(date, offset = 0) {
    const y = date.slice(0, 4);
    const n = (state.counters['letter-' + y] || 0) + 1 + offset;
    return `${pad(n, 3)}/ST/${ROMAN[Number(date.slice(5, 7)) - 1]}/${y}`;
  }
  function takeLetterNo(date) {
    const no = nextLetterNo(date);
    const key = 'letter-' + date.slice(0, 4);
    state.counters[key] = (state.counters[key] || 0) + 1;
    return no;
  }

  /** HTML satu surat tagihan (siap cetak A4). */
  function letterHTML(o) {
    const s = state.settings;
    const lv = LETTER_LEVELS[o.level] || LETTER_LEVELS[1];
    const docs = o.docs.slice().sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
    const total = docs.reduce((a, d) => a + remainingOf(d), 0);
    const ctx = { nama: esc(o.party), bisnis: esc(s.name), tanggal: longDate(o.date) };
    return `<div class="letter">
      <div class="letter-head">
        ${s.logo ? `<img src="${s.logo}" alt="" class="letter-logo-img">` : `<div class="letter-logo">${initials(s.name)}</div>`}
        <div><div class="letter-biz">${esc(s.name)}</div>
          <div>${esc(s.address)}${s.phone ? (s.address ? ' · ' : '') + 'Telp/WA ' + esc(s.phone) : ''}</div></div>
      </div>
      <div class="letter-date">${esc(s.city || '')}${s.city ? ', ' : ''}${longDate(o.date)}</div>
      <table class="letter-meta">
        <tr><td>Nomor</td><td>: ${esc(o.no)}</td></tr>
        <tr><td>Lampiran</td><td>: -</td></tr>
        <tr><td>Perihal</td><td>: <strong>${lv.perihal}</strong></td></tr>
      </table>
      <p>Kepada Yth.<br><strong>${esc(o.party)}</strong><br>${o.address ? esc(o.address).replace(/\n/g, '<br>') + '<br>' : ''}di tempat</p>
      <p>Dengan hormat,</p>
      <p>${lv.open(ctx)}</p>
      <table class="letter-table">
        <thead><tr><th>No.</th><th>No. Dokumen</th><th>Tanggal</th><th>Jatuh Tempo</th><th class="num">Total</th><th class="num">Dibayar</th><th class="num">Sisa</th><th>Keterangan</th></tr></thead>
        <tbody>${docs.map((d, i) => {
          const late = d.dueDate ? daysBetween(d.dueDate, o.date) : 0;
          return `<tr><td>${i + 1}</td><td>${esc(d.no)}</td><td>${fmtDate(d.date)}</td><td>${d.dueDate ? fmtDate(d.dueDate) : '-'}</td>
            <td class="num">${rupiah(d.total)}</td><td class="num">${rupiah(paidOf(d))}</td><td class="num">${rupiah(remainingOf(d))}</td>
            <td>${late > 0 ? 'Terlambat ' + late + ' hari' : late === 0 && d.dueDate ? 'Jatuh tempo hari ini' : d.dueDate ? 'Belum jatuh tempo' : '-'}</td></tr>`;
        }).join('')}</tbody>
        <tfoot><tr><td colspan="6"><strong>Total yang harus dibayar</strong></td><td class="num"><strong>${rupiah(total)}</strong></td><td></td></tr></tfoot>
      </table>
      <p class="letter-words">Terbilang: <em>${terbilang(total)}</em></p>
      <p>Kami mohon agar pembayaran sebesar <strong>${rupiah(total)}</strong> dapat diselesaikan paling lambat tanggal <strong>${longDate(o.deadline)}</strong>.
        ${lv.close}</p>
      ${s.payInfo ? `<p>Pembayaran dapat dilakukan melalui:<br><strong>${esc(s.payInfo).replace(/\n/g, '<br>')}</strong></p>` : ''}
      ${o.note ? `<p>${esc(o.note).replace(/\n/g, '<br>')}</p>` : ''}
      <p>Apabila pembayaran telah dilakukan, mohon abaikan surat ini dan kirimkan bukti pembayaran kepada kami${s.phone ? ' melalui ' + esc(s.phone) : ''}.
        Atas perhatian dan kerja samanya, kami ucapkan terima kasih.</p>
      <div class="letter-sign">
        <div>Hormat kami,<br>${esc(s.name)}</div>
        <div class="letter-sign-space">${s.signImage ? `<img src="${s.signImage}" alt="">` : ''}</div>
        <div><strong><u>${esc(s.signName) || '&nbsp;'.repeat(40)}</u></strong><br>${esc(s.signTitle || '')}</div>
      </div>
    </div>`;
  }

  function logLetter(o, total) {
    state.letters.push({ id: uid(), no: o.no, date: o.date, party: o.party, level: o.level, docIds: o.docs.map((d) => d.id), total });
  }

  /** Susun surat tagihan untuk satu pelanggan, dengan pratinjau langsung. */
  function letterModal(party, preselect) {
    const docs = partyDocs(party);
    if (!docs.length) return toast('Tidak ada tagihan berjalan untuk ' + party + '.', 'error');
    const t = today();
    const sel = new Set(preselect && preselect.length ? preselect : docs.map((d) => d.id));
    const prev = lettersOf(party);
    openModal('Surat Tagihan — ' + party, `
      <div class="letter-compose">
        <form id="lf" class="form-grid">
          <div class="full"><label>Tagihan yang dicantumkan</label>
            <div class="doc-checks">${docs.map((d) => `<label><input type="checkbox" name="doc" value="${d.id}" ${sel.has(d.id) ? 'checked' : ''}>
              <span><strong>${esc(d.no)}</strong> · sisa ${rupiah(remainingOf(d))}${d.dueDate ? ' · ' + dueText(d) : ''}</span></label>`).join('')}</div></div>
          <div><label>Jenis Surat</label><select name="level">${Object.entries(LETTER_LEVELS).map(([k, v]) => `<option value="${k}" ${Number(k) === suggestedLevel(party) ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
          <div><label>Tanggal Surat</label><input name="date" type="date" value="${t}" required></div>
          <div><label>Bayar Paling Lambat</label><input name="deadline" type="date" value="${addDays(t, num(state.settings.letterDays) || 7)}" required></div>
          <div><label>Nomor Surat</label><input value="${esc(nextLetterNo(t))}" disabled title="Nomor diberikan otomatis saat dicetak"></div>
          <div class="full"><label>Alamat ${esc(party)} (disimpan untuk surat berikutnya)</label><textarea name="address" rows="2" placeholder="opsional">${esc(addressOf(party))}</textarea></div>
          <div class="full"><label>Catatan tambahan</label><textarea name="note" rows="2" placeholder="opsional, mis. kesediaan dicicil"></textarea></div>
          ${prev.length ? `<div class="full muted" style="font-size:12px">Surat sebelumnya: ${prev.slice(-3).map((l) => `${esc(l.no)} (${LETTER_LEVELS[l.level].label}, ${fmtDate(l.date)})`).join('; ')}</div>` : ''}
          ${!state.settings.signName ? '<div class="full muted" style="font-size:12px">💡 Nama penanda tangan & kota bisa diisi di Pengaturan → Surat Tagihan.</div>' : ''}
          <div class="full form-actions"><button type="button" class="btn" data-close>Tutup</button><button class="btn btn-primary">🖨 Cetak / Simpan PDF</button></div>
        </form>
        <div class="letter-preview"><div class="letter-paper" id="lpreview"></div></div>
      </div>`, (root) => {
      const read = () => {
        const f = $('#lf', root);
        const ids = $$('[name=doc]:checked', f).map((x) => x.value);
        return {
          party, address: $('[name=address]', f).value.trim(), docs: docs.filter((d) => ids.includes(d.id)),
          level: Number($('[name=level]', f).value), date: $('[name=date]', f).value || t,
          deadline: $('[name=deadline]', f).value || t, note: $('[name=note]', f).value.trim(),
        };
      };
      const preview = () => {
        const o = read();
        o.no = nextLetterNo(o.date);
        $('[disabled]', root).value = o.no;
        $('#lpreview', root).innerHTML = o.docs.length ? letterHTML(o) : '<div class="empty">Pilih minimal satu tagihan.</div>';
      };
      preview();
      $('#lf', root).addEventListener('input', preview);
      $('#lf', root).onsubmit = (e) => {
        e.preventDefault();
        const o = read();
        if (!o.docs.length) return toast('Pilih minimal satu tagihan.', 'error');
        setAddress(party, o.address);
        o.no = takeLetterNo(o.date);
        logLetter(o, o.docs.reduce((a, d) => a + remainingOf(d), 0));
        save();
        printHTML(letterHTML(o));
        toast('Surat ' + o.no + ' dibuat');
        closeModal(); render();
      };
    }, true);
  }

  /** Cetak surat tagihan untuk banyak pelanggan sekaligus (satu surat per halaman). */
  function bulkLetterModal(filter = 'late') {
    const t = today();
    const groups = {};
    openDocs('receivable').forEach(({ d }) => {
      if (filter === 'late' && !(d.dueDate && d.dueDate < t)) return;
      const k = contactKey(d.party) || '(tanpa nama)';
      (groups[k] = groups[k] || { party: d.party, docs: [] }).docs.push(d);
    });
    const list = Object.values(groups).sort((a, b) => b.docs.reduce((x, d) => x + remainingOf(d), 0) - a.docs.reduce((x, d) => x + remainingOf(d), 0));
    openModal('Cetak Surat Tagihan Massal', `
      <div class="toolbar">
        <label style="margin:0">Tagihan</label>
        <select id="blFilter"><option value="late">Hanya yang sudah jatuh tempo</option><option value="all">Semua yang belum lunas</option></select>
        <span class="spacer"></span>
        <label style="margin:0">Bayar paling lambat</label><input type="date" id="blDeadline" value="${addDays(t, num(state.settings.letterDays) || 7)}">
      </div>
      <p class="muted" style="margin-top:0">Satu surat per pelanggan, masing-masing di halaman terpisah. Jenis surat disarankan otomatis dari riwayat surat sebelumnya dan bisa diubah.</p>
      <div class="table-wrap"><table>
        <thead><tr><th><input type="checkbox" id="blAll" checked style="width:auto"></th><th>Pelanggan</th><th class="num">Tagihan</th><th class="num">Total Sisa</th><th>Surat Terakhir</th><th>Jenis Surat</th></tr></thead>
        <tbody>${list.length ? list.map((g, i) => {
          const last = lettersOf(g.party).slice(-1)[0];
          return `<tr data-i="${i}"><td><input type="checkbox" class="blPick" checked style="width:auto"></td><td><strong>${esc(g.party)}</strong></td>
            <td class="num">${g.docs.length}</td><td class="num">${rupiah(g.docs.reduce((a, d) => a + remainingOf(d), 0))}</td>
            <td>${last ? `${fmtDate(last.date)} <span class="muted">(${LETTER_LEVELS[last.level].label})</span>` : '<span class="muted">belum pernah</span>'}</td>
            <td><select class="blLevel" style="width:auto">${Object.entries(LETTER_LEVELS).map(([k, v]) => `<option value="${k}" ${Number(k) === suggestedLevel(g.party) ? 'selected' : ''}>${v.label}</option>`).join('')}</select></td></tr>`;
        }).join('') : '<tr><td colspan="6" class="empty">Tidak ada tagihan untuk dicetak 👍</td></tr>'}</tbody>
      </table></div>
      <div class="form-actions"><button class="btn" data-close>Tutup</button><button class="btn btn-primary" id="blPrint" ${list.length ? '' : 'disabled'}>🖨 Cetak Surat Terpilih</button></div>`, (root) => {
      $('#blFilter', root).value = filter;
      $('#blFilter', root).onchange = (e) => bulkLetterModal(e.target.value);
      $('#blAll', root).onchange = (e) => $$('.blPick', root).forEach((c) => (c.checked = e.target.checked));
      $('#blPrint', root).onclick = () => {
        const picked = $$('tbody tr[data-i]', root).filter((tr) => $('.blPick', tr).checked);
        if (!picked.length) return toast('Pilih minimal satu pelanggan.', 'error');
        const deadline = $('#blDeadline', root).value || addDays(t, 7);
        const html = picked.map((tr) => {
          const g = list[Number(tr.dataset.i)];
          const o = { party: g.party, address: addressOf(g.party), docs: g.docs, level: Number($('.blLevel', tr).value), date: t, deadline, note: '' };
          o.no = takeLetterNo(t);
          logLetter(o, g.docs.reduce((a, d) => a + remainingOf(d), 0));
          return letterHTML(o);
        }).join('');
        save();
        printHTML(html);
        toast(picked.length + ' surat tagihan dibuat');
        closeModal(); render();
      };
    }, true);
  }

  function debtForm(kind, d) {
    const isRec = kind === 'receivable';
    const isNew = !d;
    d = d || { date: today(), party: '', description: '', total: '', dueDate: addDays(today(), 30) };
    openModal((isNew ? 'Catat ' : 'Edit ') + (isRec ? 'Piutang Lain' : 'Utang Lain'), `
      <form id="f" class="form-grid">
        <div class="full muted">${isRec ? 'Untuk piutang di luar faktur penjualan: uang yang dipinjamkan, kasbon karyawan, atau saldo piutang lama sebelum memakai aplikasi.'
          : 'Untuk utang di luar faktur pembelian: pinjaman bank/koperasi, pinjaman pribadi, atau saldo utang lama sebelum memakai aplikasi.'}</div>
        <div><label>Tanggal</label><input name="date" type="date" value="${d.date}" required ${isNew ? '' : 'disabled'}></div>
        <div><label>Jatuh Tempo</label><input name="dueDate" type="date" value="${esc(d.dueDate)}"></div>
        <div class="${isRec ? '' : 'full'}"><label>${isRec ? 'Nama Peminjam / Pelanggan' : 'Nama Kreditur / Pemasok'}</label><input name="party" value="${esc(d.party)}" required list="partyList"></div>
        ${isRec ? `<div><label>No. WhatsApp (untuk pengingat)</label><input name="phone" type="tel" value="${esc(phoneOf(d.party))}" placeholder="08xx..."></div>` : ''}
        ${partyDatalist()}
        <div class="full"><label>Keterangan</label><input name="description" value="${esc(d.description)}" placeholder="${isRec ? 'mis. Kasbon karyawan' : 'mis. Pinjaman modal Bank'}"></div>
        <div class="full"><label>Jumlah (Rp)</label><input name="total" type="number" min="1" step="any" value="${d.total}" required ${isNew ? '' : 'disabled'}></div>
        ${isNew ? `<div class="full"><label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" name="cash" checked style="width:auto">
          ${isRec ? 'Uang dikeluarkan dari kas sekarang (meminjamkan uang)' : 'Uang diterima ke kas sekarang (pinjaman masuk)'}</label>
          <div class="muted" style="font-size:12px;margin-top:4px">Hilangkan centang jika ini saldo awal / ${isRec ? 'piutang' : 'utang'} lama yang tidak memengaruhi kas hari ini.</div></div>` : ''}
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        if (isRec && fd.phone) setPhone(fd.party, fd.phone);
        if (!isNew) {
          Object.assign(d, { party: fd.party.trim(), description: fd.description.trim(), dueDate: fd.dueDate });
          save(); render(); viewDebt(d); toast('Catatan diperbarui');
          return;
        }
        state.counters[kind] = (state.counters[kind] || 0) + 1;
        const nd = {
          id: uid(), kind, no: (isRec ? 'PIU-' : 'UTG-') + pad(state.counters[kind]), date: fd.date, party: fd.party.trim(),
          description: fd.description.trim(), total: round2(num(fd.total)), dueDate: fd.dueDate, payments: [], cash: !!fd.cash,
        };
        state.debts.push(nd);
        if (nd.cash) {
          addTransaction({ date: nd.date, type: isRec ? 'expense' : 'income', category: DEBT_CAT[kind].open, amount: nd.total,
            note: (isRec ? 'Piutang ' : 'Utang ') + nd.no + ' — ' + nd.party + (nd.description ? ' (' + nd.description + ')' : ''), ref: nd.id });
        }
        save(); closeModal(); render(); toast((isRec ? 'Piutang ' : 'Utang ') + nd.no + ' tersimpan');
      };
    });
  }

  function viewDebt(d) {
    const isRec = d.kind === 'receivable';
    openModal((isRec ? 'Piutang ' : 'Utang ') + d.no, `
      <div class="report-row"><span>${isRec ? 'Peminjam / Pelanggan' : 'Kreditur / Pemasok'}</span><strong>${esc(d.party)}</strong></div>
      <div class="report-row"><span>Keterangan</span><span>${esc(d.description) || '-'}</span></div>
      <div class="report-row"><span>Tanggal</span><span>${fmtDate(d.date)}</span></div>
      <div class="report-row"><span>Sumber</span><span>${d.cash ? (isRec ? 'Uang keluar dari kas' : 'Uang masuk ke kas') : 'Saldo awal (tanpa kas)'}</span></div>
      <div class="report-row"><span>Total</span><span>${rupiah(d.total)}</span></div>
      <div class="report-row"><span>Sudah dibayar</span><span>${rupiah(paidOf(d))}</span></div>
      <div class="report-row total"><span>Sisa</span><span>${remainingOf(d) > 0 ? rupiah(remainingOf(d)) : 'LUNAS'}</span></div>
      ${paymentSection(d, 'debt')}
      <div class="form-actions"><button class="btn" id="delDebt">Hapus</button><button class="btn" id="editDebt">Edit</button><button class="btn btn-primary" data-close>Tutup</button></div>`,
    (root) => {
      bindPaymentSection(root, 'debt', d, () => viewDebt(d));
      $('#editDebt', root).onclick = () => debtForm(d.kind, d);
      $('#delDebt', root).onclick = () => {
        if (!allowDel(`Hapus ${d.no}? Semua pembayaran dan transaksi kas terkait ikut dihapus.`)) return;
        state.debts = state.debts.filter((x) => x.id !== d.id);
        state.transactions = state.transactions.filter((tx) => tx.ref !== d.id);
        save(); closeModal(); render(); toast(d.no + ' dihapus');
      };
    });
  }

  // =========================================================
  // LAPORAN
  // =========================================================
  // ---------- Analisis penjualan & laba (per barang / kategori / pelanggan / kasir) ----------
  // Diskon faktur dibagi proporsional ke setiap baris, retur penjualan mengurangi pendapatan & (jika
  // masuk stok lagi) HPP — sehingga totalnya sama persis dengan Laba Kotor di laporan laba rugi.
  function salesLines(from, to) {
    const inRange = (d) => (!from || d >= from) && (!to || d <= to);
    const out = [];
    state.sales.filter((s) => inRange(s.date)).forEach((s) => {
      s.items.forEach((i) => out.push({ pid: i.productId, name: i.name, qty: bq(i), revenue: i.qty * netUnitPrice(s, i), cogs: i.qty * i.cost, party: s.party || '', by: s.by || '', invId: s.id, date: s.date }));
    });
    state.returns.filter((r) => r.kind === 'sale' && inRange(r.date)).forEach((r) => {
      const sum = r.items.reduce((a, i) => a + i.qty * i.price, 0);
      const f = sum > 0 ? r.total / sum : 0;
      const inv = invoiceOf(r);
      r.items.forEach((i) => out.push({ pid: i.productId, name: i.name, qty: -bq(i), revenue: -i.qty * i.price * f, cogs: r.restock ? -i.qty * i.cost : 0, party: r.party || '', by: (inv && inv.by) || '', date: r.date }));
    });
    return out;
  }
  const catOf = (pid) => ((product(pid) || {}).category || '').trim() || 'Tanpa kategori';

  function salesAnalysis(from, to, by) {
    const keyOf = { item: (l) => l.pid, cat: (l) => catOf(l.pid), party: (l) => l.party || 'Umum', user: (l) => l.by || '(tanpa nama)' }[by];
    const g = new Map();
    salesLines(from, to).forEach((l) => {
      const k = keyOf(l);
      const x = g.get(k) || { key: k, qty: 0, revenue: 0, cogs: 0, invs: new Set(), items: new Set(), last: '' };
      x.qty += l.qty; x.revenue += l.revenue; x.cogs += l.cogs;
      if (l.invId) x.invs.add(l.invId);
      x.items.add(l.pid);
      if (l.date > x.last) x.last = l.date;
      if (by === 'item') x.name = (product(l.pid) || l).name;
      g.set(k, x);
    });
    return [...g.values()].map((x) => {
      const revenue = round2(x.revenue), cogs = round2(x.cogs);
      const p = by === 'item' ? product(x.key) : null;
      return { key: x.key, name: by === 'item' ? x.name : x.key, p, qty: round2(x.qty), revenue, cogs, profit: round2(revenue - cogs),
        margin: revenue > 0 ? (revenue - cogs) / revenue : null, count: x.invs.size, items: x.items.size, last: x.last };
    }).filter((x) => x.qty !== 0 || x.revenue !== 0 || x.cogs !== 0);
  }

  /** Barang yang masih ada stoknya tetapi tidak terjual pada periode. */
  function deadStock(from, to) {
    const sold = new Set(salesLines(from, to).filter((l) => l.qty > 0).map((l) => l.pid));
    const lastSale = {};
    state.sales.forEach((s) => s.items.forEach((i) => { if (!lastSale[i.productId] || s.date > lastSale[i.productId]) lastSale[i.productId] = s.date; }));
    return state.products.filter((p) => p.stock > 0 && !sold.has(p.id))
      .map((p) => ({ p, value: round2(p.stock * p.buyPrice), last: lastSale[p.id] || '' }))
      .sort((a, b) => b.value - a.value);
  }
  const fmtPct = (v) => (v === null ? '—' : (v * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%');

  // ---------- Tren penjualan (grafik SVG tanpa pustaka) ----------
  // Pendapatan & laba kotor bersih (diskon, promo & retur sudah diperhitungkan — sama dengan laba rugi).
  const VIZ = { s1: '#257de0', s2: '#f47230', grid: '#e5e7eb', axis: '#6b7280', text: '#1f2937' };
  /** Format ringkas untuk sumbu: 0, 500 rb, 1,2 jt, 3 M. */
  function compactRp(v) {
    const a = Math.abs(v), sg = v < 0 ? '−' : '';
    if (a >= 1e9) return sg + (a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
    if (a >= 1e6) return sg + (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    if (a >= 1e3) return sg + (a / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' rb';
    return sg + fmtNum(Math.round(a));
  }
  function niceTicks(min, max, count = 4) {
    if (max === min) max = min + 1;
    const raw = (max - min) / count, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(round2(v));
    return out;
  }
  const svgEl = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const mondayOf = (d) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return isoDate(x); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DAY_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const shortDate = (d) => +d.slice(8) + ' ' + MONTHS[+d.slice(5, 7) - 1];

  function trendData(from, to, gran) {
    const lines = salesLines(from, to);
    const dates = state.sales.map((s) => s.date).filter((d) => (!from || d >= from) && (!to || d <= to));
    const first = from || dates.concat(lines.map((l) => l.date)).sort()[0] || today();
    const last = to || today();
    const keyOf = (d) => (gran === 'day' ? d : gran === 'week' ? mondayOf(d) : d.slice(0, 7));
    const buckets = new Map();
    for (let d = first, guard = 0; d <= last && guard < 4000; d = addDays(d, 1), guard++) {
      const k = keyOf(d);
      if (!buckets.has(k)) buckets.set(k, { key: k, start: d, end: d, revenue: 0, cogs: 0, count: 0 });
      buckets.get(k).end = d;
    }
    lines.forEach((l) => { const b = buckets.get(keyOf(l.date)); if (b) { b.revenue += l.revenue; b.cogs += l.cogs; } });
    dates.forEach((d) => { const b = buckets.get(keyOf(d)); if (b) b.count++; });
    return [...buckets.values()].map((b) => Object.assign(b, {
      revenue: round2(b.revenue), profit: round2(b.revenue - b.cogs),
      label: gran === 'day' ? shortDate(b.start) : gran === 'week' ? shortDate(b.start) + (b.end !== b.start ? '–' + shortDate(b.end) : '') : MONTHS[+b.key.slice(5) - 1] + ' ' + b.key.slice(0, 4),
      tick: gran === 'month' ? MONTHS[+b.key.slice(5) - 1] + (b.key.slice(5) === '01' ? ' ' + b.key.slice(2, 4) : '') : shortDate(b.start),
    }));
  }

  /** Tooltip bersama: isi dibangun dengan textContent (tanpa HTML dari data). */
  function showTip(tip, host, x, y, title, rows) {
    tip.textContent = '';
    const h = document.createElement('div'); h.className = 'viz-tip-title'; h.textContent = title; tip.appendChild(h);
    rows.forEach(([color, label, value]) => {
      const r = document.createElement('div'); r.className = 'viz-tip-row';
      if (color) { const sw = document.createElement('span'); sw.className = 'viz-sw'; sw.style.background = color; r.appendChild(sw); }
      const v = document.createElement('strong'); v.textContent = value;
      const l = document.createElement('span'); l.textContent = label;
      r.append(v, l); tip.appendChild(r);
    });
    tip.hidden = false;
    const W = host.clientWidth, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(W - tw, x + 14 > W - tw ? x - tw - 14 : x + 14)) + 'px';
    tip.style.top = Math.max(0, y - 10) + 'px';
  }

  /** Grafik garis (satu sumbu Rp). series: [{key, name, color, area}] */
  function lineChart(host, data, series, onHover) {
    host.textContent = '';
    const W = Math.max(320, host.clientWidth), H = 260, m = { l: 58, r: 18, t: 14, b: 30 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const vals = data.flatMap((d) => series.map((s) => d[s.key]));
    const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const Y = (v) => m.t + ph - ((v - y0) / (y1 - y0)) * ph;
    const X = (i) => m.l + (data.length === 1 ? pw / 2 : (i / (data.length - 1)) * pw);
    const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Grafik tren ' + series.map((s) => s.name).join(' dan ') });
    ticks.forEach((t) => {
      svg.appendChild(svgEl('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: t === 0 && y0 < 0 ? '#9ca3af' : VIZ.grid, 'stroke-width': 1 }));
      const tx = svgEl('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'viz-axis' }); tx.textContent = compactRp(t); svg.appendChild(tx);
    });
    const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(pw / 70))));
    data.forEach((d, i) => {
      if (i % every && i !== data.length - 1) return;
      if (i !== data.length - 1 && data.length - 1 - i < every * 0.6) return; // jangan bertabrakan dengan label terakhir
      const tx = svgEl('text', { x: X(i), y: H - 8, 'text-anchor': data.length === 1 ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle', class: 'viz-axis' });
      tx.textContent = d.tick; svg.appendChild(tx);
    });
    const path = (key) => data.map((d, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(d[key]).toFixed(1)).join(' ');
    series.forEach((s) => {
      if (s.area && data.length > 1) svg.appendChild(svgEl('path', { d: path(s.key) + ` L${X(data.length - 1)} ${Y(Math.max(0, y0))} L${X(0)} ${Y(Math.max(0, y0))} Z`, fill: s.color, opacity: 0.1 }));
    });
    series.forEach((s) => {
      svg.appendChild(svgEl('path', { d: path(s.key), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      const li = data.length - 1;
      svg.appendChild(svgEl('circle', { cx: X(li), cy: Y(data[li][s.key]), r: 4, fill: s.color, stroke: '#fff', 'stroke-width': 2 }));
    });
    const cross = svgEl('line', { y1: m.t, y2: m.t + ph, stroke: VIZ.axis, 'stroke-width': 1, visibility: 'hidden' });
    svg.appendChild(cross);
    const dots = series.map((s) => { const c = svgEl('circle', { r: 5, fill: s.color, stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' }); svg.appendChild(c); return c; });
    const hit = svgEl('rect', { x: m.l - 10, y: m.t, width: pw + 20, height: ph, fill: 'transparent', tabindex: 0, class: 'viz-hit' });
    svg.appendChild(hit);
    host.appendChild(svg);
    let cur = -1;
    const show = (i) => {
      cur = Math.max(0, Math.min(data.length - 1, i));
      cross.setAttribute('x1', X(cur)); cross.setAttribute('x2', X(cur)); cross.setAttribute('visibility', 'visible');
      dots.forEach((c, k) => { c.setAttribute('cx', X(cur)); c.setAttribute('cy', Y(data[cur][series[k].key])); c.setAttribute('visibility', 'visible'); });
      onHover(cur, X(cur), Math.min(...series.map((s) => Y(data[cur][s.key]))));
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach((c) => c.setAttribute('visibility', 'hidden')); onHover(-1); };
    hit.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(); const x = e.clientX - r.left; show(data.length === 1 ? 0 : Math.round(((x - m.l) / pw) * (data.length - 1))); });
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
    hit.addEventListener('focus', () => show(cur < 0 ? data.length - 1 : cur));
    hit.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(cur + (e.key === 'ArrowLeft' ? -1 : 1)); } });
  }

  /** Grafik kolom satu seri. items: [{label, value, tip:[...rows], title}] */
  function columnChart(host, items, color, fmtTick, fmtVal, tip, wrap) {
    host.textContent = '';
    const W = Math.max(260, host.clientWidth), H = 190, m = { l: 46, r: 8, t: 20, b: 26 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const ticks = niceTicks(0, Math.max(0, ...items.map((x) => x.value)), 3);
    const y1 = ticks[ticks.length - 1];
    const Y = (v) => m.t + ph - (v / y1) * ph;
    const band = pw / items.length, bw = Math.min(24, band - 2);
    const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' });
    ticks.forEach((t) => {
      svg.appendChild(svgEl('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: VIZ.grid, 'stroke-width': 1 }));
      const tx = svgEl('text', { x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'viz-axis' }); tx.textContent = fmtTick(t); svg.appendChild(tx);
    });
    const maxI = items.reduce((b, x, i) => (x.value > items[b].value ? i : b), 0);
    const labelEvery = Math.max(1, Math.ceil(items.length / Math.floor(pw / 26)));
    items.forEach((it, i) => {
      const cx = m.l + band * i + band / 2, x = cx - bw / 2, top = Y(it.value), base = Y(0), h = base - top;
      if (h > 0) {
        const r = Math.min(4, h, bw / 2);
        svg.appendChild(svgEl('path', { d: `M${x} ${base} V${top + r} Q${x} ${top} ${x + r} ${top} H${x + bw - r} Q${x + bw} ${top} ${x + bw} ${top + r} V${base} Z`, fill: color }));
      }
      if (i === maxI && it.value > 0) { const t = svgEl('text', { x: cx, y: top - 6, 'text-anchor': 'middle', class: 'viz-val' }); t.textContent = fmtVal(it.value); svg.appendChild(t); }
      if (i % labelEvery === 0) { const t = svgEl('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'viz-axis' }); t.textContent = it.label; svg.appendChild(t); }
      const hit = svgEl('rect', { x: m.l + band * i, y: m.t, width: band, height: ph, fill: 'transparent', tabindex: 0, class: 'viz-hit' });
      const on = () => { const hr = host.getBoundingClientRect(), wr = wrap.getBoundingClientRect(); showTip(tip, wrap, hr.left - wr.left + cx, hr.top - wr.top + top, it.title, it.tip); };
      hit.addEventListener('pointerenter', on); hit.addEventListener('focus', on);
      hit.addEventListener('pointerleave', () => (tip.hidden = true)); hit.addEventListener('blur', () => (tip.hidden = true));
      svg.appendChild(hit);
    });
    host.appendChild(svg);
  }

  function renderReports(el) {
    const m = monthKey(today());
    const ana = { tab: 'item', sort: 'profit', q: '', cat: '', all: false };
    el.innerHTML = `
      <div class="toolbar">
        <label style="margin:0">Periode</label>
        <select id="preset">
          <option value="month">Bulan ini</option><option value="lastmonth">Bulan lalu</option>
          <option value="year">Tahun ini</option><option value="all">Semua</option><option value="custom">Kustom</option>
        </select>
        <input type="date" id="from" value="${m}-01"><span class="muted">s/d</span><input type="date" id="to" value="${today()}">
      </div>
      <div class="grid grid-2" id="reports"></div>`;

    const setPreset = () => {
      const p = $('#preset').value;
      const d = new Date();
      const iso = (x) => x.getFullYear() + '-' + pad(x.getMonth() + 1, 2) + '-' + pad(x.getDate(), 2);
      if (p === 'month') { $('#from').value = iso(new Date(d.getFullYear(), d.getMonth(), 1)); $('#to').value = iso(d); }
      if (p === 'lastmonth') { $('#from').value = iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)); $('#to').value = iso(new Date(d.getFullYear(), d.getMonth(), 0)); }
      if (p === 'year') { $('#from').value = d.getFullYear() + '-01-01'; $('#to').value = iso(d); }
      if (p === 'all') { $('#from').value = ''; $('#to').value = ''; }
      draw();
    };

    const trend = { gran: '', table: false };
    const drawTrend = (from, to) => {
      const card = $('#trendCard');
      if (!card) return;
      const P = can('profit');
      const inR = (d) => (!from || d >= from) && (!to || d <= to);
      const sales = state.sales.filter((s) => inR(s.date));
      const first = from || sales.map((s) => s.date).sort()[0] || today();
      const last = to || today();
      const span = Math.max(1, daysBetween(first, last) + 1);
      const auto = span <= 62 ? 'day' : span <= 210 ? 'week' : 'month';
      const gran = trend.gran || auto;
      const data = trendData(from, to, gran);
      const lines = salesLines(from, to);
      const rev = round2(lines.reduce((a, l) => a + l.revenue, 0)), prof = round2(rev - lines.reduce((a, l) => a + l.cogs, 0));
      const best = data.reduce((b, d) => (!b || d.revenue > b.revenue ? d : b), null);
      let change = '';
      if (from && to) {
        const pf = addDays(from, -span), pt = addDays(from, -1);
        const prev = profitLoss(pf, pt).revenue;
        change = prev > 0 ? (() => { const c = (rev - prev) / prev; return `<span class="${c >= 0 ? 'text-green' : 'text-red'}">${c >= 0 ? '▲ naik' : '▼ turun'} ${fmtPct(Math.abs(c))}</span> dari ${rupiah(prev)} (${fmtDate(pf)} – ${fmtDate(pt)})`; })()
          : `Periode sebelumnya (${fmtDate(pf)} – ${fmtDate(pt)}) belum ada penjualan`;
      }
      const series = [{ key: 'revenue', name: 'Pendapatan', color: VIZ.s1, area: true }].concat(P ? [{ key: 'profit', name: 'Laba kotor', color: VIZ.s2 }] : []);
      const granName = { day: 'harian', week: 'mingguan', month: 'bulanan' }[gran];
      // pola per hari (Senin dulu) & jam ramai
      const wdRev = [0, 0, 0, 0, 0, 0, 0], wdCnt = [0, 0, 0, 0, 0, 0, 0], wdTrx = [0, 0, 0, 0, 0, 0, 0];
      for (let d = first, g = 0; d <= last && g < 4000; d = addDays(d, 1), g++) wdCnt[new Date(d + 'T00:00:00').getDay()]++;
      lines.forEach((l) => (wdRev[new Date(l.date + 'T00:00:00').getDay()] += l.revenue));
      sales.forEach((s) => wdTrx[new Date(s.date + 'T00:00:00').getDay()]++);
      const wd = [1, 2, 3, 4, 5, 6, 0].map((k) => ({ label: DAY_NAMES[k], value: wdCnt[k] ? round2(wdRev[k] / wdCnt[k]) : 0, title: DAY_LONG[k],
        tip: [[VIZ.s1, 'rata-rata pendapatan', rupiah(wdCnt[k] ? wdRev[k] / wdCnt[k] : 0)], ['', 'transaksi (' + wdCnt[k] + ' hari)', fmtNum(wdTrx[k])]] }));
      const hrs = {};
      sales.filter((s) => s.time).forEach((s) => { const h = +s.time.slice(0, 2); const x = hrs[h] || (hrs[h] = { n: 0, amt: 0 }); x.n++; x.amt += s.total; });
      const hk = Object.keys(hrs).map(Number);
      const hourItems = hk.length ? Array.from({ length: Math.max(...hk) - Math.min(...hk) + 1 }, (_, i) => Math.min(...hk) + i)
        .map((h) => ({ label: pad(h, 2), value: (hrs[h] || {}).n || 0, title: `Jam ${pad(h, 2)}.00–${pad(h, 2)}.59`, tip: [[VIZ.s1, 'transaksi', fmtNum((hrs[h] || {}).n || 0)], ['', 'penjualan', rupiah((hrs[h] || {}).amt || 0)]] })) : [];
      const peak = hourItems.reduce((b, x) => (!b || x.value > b.value ? x : b), null);

      card.innerHTML = `
        <div class="toolbar"><div><h3 style="margin:0">Tren Penjualan</h3><div class="muted" style="font-size:13px">${fmtDate(first)} – ${fmtDate(last)} · per ${granName.replace('an', '')}${gran === 'day' ? '' : ''}</div></div><span class="spacer"></span>
          <select id="trGran" title="Kelompokkan per"><option value="">Otomatis (${{ day: 'harian', week: 'mingguan', month: 'bulanan' }[auto]})</option><option value="day" ${trend.gran === 'day' ? 'selected' : ''}>Harian</option><option value="week" ${trend.gran === 'week' ? 'selected' : ''}>Mingguan</option><option value="month" ${trend.gran === 'month' ? 'selected' : ''}>Bulanan</option></select>
          <button class="btn btn-sm" id="trTable">${trend.table ? '📈 Grafik' : '▦ Tabel'}</button></div>
        <div class="trend-stats">
          <div><div class="stat-label">Pendapatan bersih</div><div class="trend-num">${rupiah(rev)}</div><div class="stat-sub">${change || '&nbsp;'}</div></div>
          ${P ? `<div><div class="stat-label">Laba kotor</div><div class="trend-num ${prof < 0 ? 'text-red' : ''}">${rupiah(prof)}</div><div class="stat-sub">margin ${fmtPct(rev > 0 ? prof / rev : null)}</div></div>` : ''}
          <div><div class="stat-label">Transaksi</div><div class="trend-num">${fmtNum(sales.length)}</div><div class="stat-sub">rata-rata ${rupiah(sales.length ? rev / sales.length : 0)} / transaksi</div></div>
          <div><div class="stat-label">Rata-rata per hari</div><div class="trend-num">${rupiah(rev / span)}</div><div class="stat-sub">${fmtNum(span)} hari</div></div>
          <div><div class="stat-label">${gran === 'day' ? 'Hari' : gran === 'week' ? 'Minggu' : 'Bulan'} terbaik</div><div class="trend-num">${best && best.revenue > 0 ? esc(best.label) : '—'}</div><div class="stat-sub">${best && best.revenue > 0 ? rupiah(best.revenue) : '&nbsp;'}</div></div>
        </div>
        ${!sales.length && !lines.length ? '<div class="empty">Belum ada penjualan pada periode ini.</div>' : `
        ${series.length > 1 && !trend.table ? `<div class="viz-legend">${series.map((s) => `<span><i class="viz-sw" style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>` : ''}
        <div class="viz-wrap" id="trWrap">${trend.table ? `<div class="table-wrap" style="max-height:340px"><table><thead><tr><th>Periode</th><th class="num">Transaksi</th><th class="num">Pendapatan</th>${P ? '<th class="num">Laba kotor</th>' : ''}</tr></thead><tbody>${data.slice().reverse().map((d) => `<tr><td>${esc(d.label)}</td><td class="num">${fmtNum(d.count)}</td><td class="num">${rupiah(d.revenue)}</td>${P ? `<td class="num ${d.profit < 0 ? 'text-red' : ''}">${rupiah(d.profit)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div id="trChart"></div>'}<div class="viz-tip" hidden></div></div>
        <div class="grid grid-2 mt">
          <div class="viz-wrap" id="wdWrap"><div class="stat-label">Rata-rata pendapatan per hari</div><div class="muted" style="font-size:12px">hari apa yang paling ramai</div><div id="wdChart"></div><div class="viz-tip" hidden></div></div>
          <div class="viz-wrap" id="hrWrap"><div class="stat-label">Jam ramai</div><div class="muted" style="font-size:12px">${peak && peak.value ? `jumlah transaksi per jam · tersibuk jam ${peak.label}.00` : 'jumlah transaksi per jam'}</div>${hourItems.length ? '<div id="hrChart"></div>' : '<div class="empty" style="padding:30px 0">Belum ada data jam transaksi.</div>'}<div class="viz-tip" hidden></div></div>
        </div>`}`;
      $('#trGran', card).onchange = (e) => { trend.gran = e.target.value; drawTrend(from, to); };
      $('#trTable', card).onclick = () => { trend.table = !trend.table; drawTrend(from, to); };
      if ($('#trChart', card)) {
        const wrap = $('#trWrap', card), tip = $('.viz-tip', wrap);
        lineChart($('#trChart', card), data, series, (i, x, y) => {
          if (i < 0) { tip.hidden = true; return; }
          const d = data[i];
          showTip(tip, wrap, x, y, d.label + (gran === 'day' ? ' (' + DAY_LONG[new Date(d.start + 'T00:00:00').getDay()] + ')' : ''),
            series.map((s) => [s.color, s.name.toLowerCase(), rupiah(d[s.key])]).concat([['', 'transaksi', fmtNum(d.count)]]));
        });
      }
      const col = (id, items, fmtT, fmtV) => { const host = $('#' + id, card); if (!host) return; const wrap = host.parentElement; columnChart(host, items, VIZ.s1, fmtT, fmtV, $('.viz-tip', wrap), wrap); };
      col('wdChart', wd, compactRp, compactRp);
      col('hrChart', hourItems, (v) => fmtNum(v), (v) => fmtNum(v));
    };
    renderReports.redrawTrend = () => drawTrend($('#from') ? $('#from').value : '', $('#to') ? $('#to').value : '');

    const drawAna = (from, to, pl, refocus) => {
      const card = $('#anaCard');
      if (!card) return;
      const P = can('profit');
      const tabs = [['item', 'Per Barang'], ['cat', 'Per Kategori'], ['party', 'Per Pelanggan']]
        .concat(state.sales.some((s) => s.by) ? [['user', 'Per Kasir']] : []).concat([['dead', 'Tidak Laku']]);
      if (!tabs.some((t) => t[0] === ana.tab)) ana.tab = 'item';
      const q = ana.q.trim().toLowerCase();
      const match = (t) => !q || t.toLowerCase().includes(q);
      const LIMIT = 20;
      let table = '', foot = '', csv = [], count = 0, note = '';
      const bar = (v, max) => `<div class="share"><div class="share-bar"><span style="width:${max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0}%"></span></div><small>${max > 0 ? fmtPct(v / max) : '—'}</small></div>`;
      const money = (v, cls) => `<td class="num ${cls || (v < 0 ? 'text-red' : '')}">${rupiah(v)}</td>`;

      if (ana.tab === 'dead') {
        const list = deadStock(from, to).filter((x) => match(x.p.name + ' ' + x.p.sku + ' ' + (x.p.category || '')));
        count = list.length;
        const shown = ana.all ? list : list.slice(0, LIMIT);
        const total = round2(list.reduce((a, x) => a + x.value, 0));
        table = `<thead><tr><th>#</th><th>Barang</th><th class="num">Stok</th>${P ? '<th class="num">Nilai Stok (modal)</th>' : ''}<th>Terakhir Terjual</th></tr></thead>
          <tbody>${shown.length ? shown.map((x, k) => `<tr><td>${k + 1}</td><td style="white-space:normal"><strong>${esc(x.p.name)}</strong><br><span class="muted" style="font-size:12px">${esc(x.p.sku)} · ${esc(catOf(x.p.id))}</span></td>
            <td class="num">${fmtNum(x.p.stock)} ${esc(x.p.unit)}${unitsOf(x.p).length ? `<br><span class="muted" style="font-size:12px">${esc(fmtUnits(x.p, x.p.stock))}</span>` : ''}</td>
            ${P ? `<td class="num">${rupiah(x.value)}</td>` : ''}
            <td>${x.last ? `${fmtDate(x.last)} <span class="muted">(${fmtNum(daysBetween(x.last, today()))} hari lalu)</span>` : '<span class="badge badge-red">Belum pernah terjual</span>'}</td></tr>`).join('')
            : `<tr><td colspan="5" class="empty">${q ? 'Tidak ada yang cocok.' : 'Semua barang yang punya stok terjual pada periode ini 👍'}</td></tr>`}</tbody>`;
        if (list.length && P) foot = `<tfoot><tr><td colspan="3"><strong>Total ${fmtNum(list.length)} barang</strong></td><td class="num"><strong>${rupiah(total)}</strong></td><td></td></tr></tfoot>`;
        note = 'Barang yang masih ada stoknya tetapi tidak terjual sama sekali pada periode ini — modal yang tertahan. Pertimbangkan promo, bundling, atau retur ke pemasok.';
        csv = [['SKU', 'Barang', 'Kategori', 'Stok', 'Satuan', 'Nilai Stok', 'Terakhir Terjual'], ...list.map((x) => [x.p.sku, x.p.name, catOf(x.p.id), x.p.stock, x.p.unit, x.value, x.last])];
      } else {
        const all = salesAnalysis(from, to, ana.tab);
        let list = all.filter((x) => (ana.tab !== 'item' || !ana.cat || catOf(x.key) === ana.cat)
          && match(x.name + (x.p ? ' ' + x.p.sku + ' ' + (x.p.category || '') : '')));
        const filtered = list.length !== all.length;
        const key = !P && ['profit', 'margin'].includes(ana.sort) ? 'revenue' : ana.sort;
        list.sort((a, b) => key === 'name' ? a.name.localeCompare(b.name)
          : key === 'margin' ? (b.margin ?? -1e9) - (a.margin ?? -1e9)
          : key === 'qty' ? (ana.tab === 'item' ? b.qty - a.qty : b.count - a.count)
          : b[key] - a[key]);
        count = list.length;
        const sum = (f) => round2(list.reduce((a, x) => a + x[f], 0));
        const T = { revenue: sum('revenue'), cogs: sum('cogs'), profit: sum('profit') };
        const shareKey = P ? 'profit' : 'revenue';
        const shareMax = list.reduce((a, x) => a + Math.max(0, x[shareKey]), 0);
        const shown = ana.all ? list : list.slice(0, LIMIT);
        const first = { item: 'Barang', cat: 'Kategori', party: 'Pelanggan', user: 'Kasir' }[ana.tab];
        const isItem = ana.tab === 'item', isCat = ana.tab === 'cat', isPeople = !isItem && !isCat;
        const cols = 2 + (isItem ? 2 : isCat ? 2 : 2) + 1 + (P ? 3 : 0) + 1;
        table = `<thead><tr><th>#</th><th>${first}</th>
            ${isItem ? '<th class="num">Terjual</th><th class="num">Transaksi</th>' : isCat ? '<th class="num">Jenis Barang</th><th class="num">Transaksi</th>' : '<th class="num">Transaksi</th><th class="num">Rata-rata / Transaksi</th>'}
            <th class="num">Pendapatan</th>${P ? '<th class="num">HPP</th><th class="num">Laba Kotor</th><th class="num">Margin</th>' : ''}<th>Porsi ${P ? 'Laba' : 'Pendapatan'}</th></tr></thead>
          <tbody>${shown.length ? shown.map((x, k) => `<tr>
            <td>${k + 1}</td>
            <td style="white-space:normal">${isItem ? `<strong>${esc(x.name)}</strong>${P && x.profit < 0 ? ' <span class="badge badge-red">rugi</span>' : ''}<br><span class="muted" style="font-size:12px">${x.p ? esc(x.p.sku) + ' · ' : ''}${esc(catOf(x.key))}</span>`
              : isCat ? `<a href="#" data-cat="${esc(x.key)}" title="Lihat barang di kategori ini"><strong>${esc(x.name)}</strong></a>`
              : `<strong>${esc(x.name)}</strong><br><span class="muted" style="font-size:12px">terakhir ${fmtDate(x.last)}</span>`}</td>
            ${isItem ? `<td class="num">${fmtNum(x.qty)} ${esc(x.p ? x.p.unit : '')}${x.p && unitsOf(x.p).length && x.qty > 0 ? `<br><span class="muted" style="font-size:12px">${esc(fmtUnits(x.p, x.qty))}</span>` : ''}</td><td class="num">${fmtNum(x.count)}</td>`
              : isCat ? `<td class="num">${fmtNum(x.items)}</td><td class="num">${fmtNum(x.count)}</td>`
              : `<td class="num">${fmtNum(x.count)}</td><td class="num">${rupiah(x.count ? round2(x.revenue / x.count) : 0)}</td>`}
            ${money(x.revenue, ' ')}${P ? money(-x.cogs, 'muted') + money(x.profit) + `<td class="num ${x.margin !== null && x.margin < 0 ? 'text-red' : ''}">${fmtPct(x.margin)}</td>` : ''}
            <td>${bar(Math.max(0, x[shareKey]), shareMax)}</td></tr>`).join('')
            : `<tr><td colspan="${cols}" class="empty">${q || ana.cat ? 'Tidak ada yang cocok.' : 'Belum ada penjualan pada periode ini.'}</td></tr>`}</tbody>`;
        if (list.length) foot = `<tfoot><tr><td colspan="4"><strong>Total${filtered ? ' (hasil filter)' : ''} · ${fmtNum(list.length)} ${first.toLowerCase()}</strong></td>
          <td class="num"><strong>${rupiah(T.revenue)}</strong></td>${P ? `<td class="num muted">${rupiah(-T.cogs)}</td><td class="num"><strong class="${T.profit < 0 ? 'text-red' : ''}">${rupiah(T.profit)}</strong></td><td class="num">${fmtPct(T.revenue > 0 ? T.profit / T.revenue : null)}</td>` : ''}<td></td></tr></tfoot>`;
        note = 'Pendapatan sudah dipotong diskon faktur (dibagi rata sesuai nilai baris) dan retur penjualan. HPP memakai harga modal rata-rata saat barang terjual.'
          + (!filtered && P ? ` Total sama dengan Laba Kotor di laporan laba rugi (${rupiah(pl.gross)}).` : '');
        csv = [[first, ...(isItem ? ['SKU', 'Kategori', 'Terjual', 'Satuan'] : isCat ? ['Jenis Barang'] : []), 'Transaksi', 'Pendapatan', ...(P ? ['HPP', 'Laba Kotor', 'Margin %'] : [])],
          ...list.map((x) => [x.name, ...(isItem ? [x.p ? x.p.sku : '', catOf(x.key), x.qty, x.p ? x.p.unit : ''] : isCat ? [x.items] : []), x.count, round2(x.revenue), ...(P ? [x.cogs, x.profit, x.margin === null ? '' : round2(x.margin * 100)] : [])])];
      }

      card.innerHTML = `
        <div class="toolbar"><h3 style="margin:0">Analisis Penjualan &amp; Laba</h3><span class="spacer"></span>
          <input id="anaQ" placeholder="Cari…" value="${esc(ana.q)}" style="width:180px">
          ${ana.tab !== 'dead' ? `<select id="anaSort">${[['profit', 'Urut: Laba terbesar'], ['revenue', 'Urut: Pendapatan terbesar'], ['margin', 'Urut: Margin tertinggi'], ['qty', ana.tab === 'item' ? 'Urut: Paling banyak terjual' : 'Urut: Transaksi terbanyak'], ['name', 'Urut: Nama']]
            .filter((o) => P || !['profit', 'margin'].includes(o[0])).map((o) => `<option value="${o[0]}" ${o[0] === ana.sort ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>` : ''}
          <button class="btn btn-sm" id="anaCsv">⬇ CSV</button></div>
        <div class="chips" style="margin:4px 0 10px">${tabs.map((t) => `<button class="chip ${t[0] === ana.tab ? 'active' : ''}" data-tab="${t[0]}">${t[1]}</button>`).join('')}
          ${ana.tab === 'item' && ana.cat ? `<button class="chip" id="anaClearCat" title="Hapus filter kategori">Kategori: ${esc(ana.cat)} ✕</button>` : ''}</div>
        <div class="table-wrap"><table class="ana-table">${table}${foot}</table></div>
        ${count > LIMIT ? `<div class="mt"><button class="btn btn-sm" id="anaAll">${ana.all ? 'Tampilkan ' + LIMIT + ' teratas' : 'Tampilkan semua (' + fmtNum(count) + ')'}</button></div>` : ''}
        <p class="muted" style="font-size:12px">${note}</p>`;

      const again = (rf) => drawAna(from, to, pl, rf);
      card.onclick = (e) => {
        const t = e.target.closest('[data-tab],[data-cat],#anaAll,#anaClearCat,#anaCsv');
        if (!t) return;
        e.preventDefault();
        if (t.dataset.tab) { ana.tab = t.dataset.tab; ana.all = false; ana.q = ''; if (t.dataset.tab !== 'item') ana.cat = ''; return again(); }
        if (t.dataset.cat !== undefined) { ana.tab = 'item'; ana.cat = t.dataset.cat; ana.all = false; ana.q = ''; return again(); }
        if (t.id === 'anaClearCat') { ana.cat = ''; return again(); }
        if (t.id === 'anaAll') { ana.all = !ana.all; return again(); }
        if (t.id === 'anaCsv') downloadFile('analisis-' + { item: 'barang', cat: 'kategori', party: 'pelanggan', user: 'kasir', dead: 'tidak-laku' }[ana.tab] + '-' + (from || 'awal') + '_' + (to || today()) + '.csv', toCSV(csv), 'text/csv');
      };
      $('#anaQ', card).oninput = (e) => { ana.q = e.target.value; again(true); };
      if ($('#anaSort', card)) $('#anaSort', card).onchange = (e) => { ana.sort = e.target.value; again(); };
      if (refocus) { const i = $('#anaQ', card); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    };

    const draw = () => {
      const from = $('#from').value, to = $('#to').value;
      const pl = profitLoss(from, to);
      const inRange = (d) => (!from || d >= from) && (!to || d <= to);

      const row = (label, val, cls = '') => `<div class="report-row ${cls}"><span>${label}</span><span>${rupiah(val)}</span></div>`;

      $('#reports').innerHTML = `
        <div class="card">
          <div class="toolbar"><h3 style="margin:0">Laporan Laba Rugi</h3><span class="spacer"></span><button class="btn btn-sm" id="plCsv">⬇ CSV</button></div>
          ${pl.salesReturns ? row('Penjualan', pl.grossSales, 'indent') + row('Retur Penjualan', -pl.salesReturns, 'indent') : ''}
          ${row(pl.salesReturns ? 'Pendapatan Penjualan Bersih' : 'Pendapatan Penjualan', pl.revenue)}
          ${row('Harga Pokok Penjualan (HPP)', -pl.cogs, 'indent')}
          ${row('<strong>Laba Kotor</strong>', pl.gross, 'total')}
          ${pl.stockDiff ? row('Selisih Stok (opname & penyesuaian)', pl.stockDiff, 'indent') : ''}
          ${Object.entries(pl.otherIncome).map(([k, v]) => row(esc(k), v, 'indent')).join('')}
          ${row('Total Pendapatan Lain', pl.totalOther)}
          ${Object.entries(pl.expenses).map(([k, v]) => row(esc(k), -v, 'indent')).join('')}
          ${row('Total Beban Operasional', -pl.totalExp)}
          ${row('<strong>LABA BERSIH</strong>', pl.net, 'total')}
          <p class="muted" style="font-size:12px">Pembelian barang dicatat sebagai persediaan (HPP dihitung saat barang terjual). Penjualan tempo diakui saat faktur dibuat, meskipun belum dibayar. Modal, prive, dan pinjaman tidak termasuk laba rugi.</p>
        </div>

        <div class="card">
          <h3>Ringkasan Arus Kas</h3>
          ${row('Total Kas Masuk', pl.cashIn)}
          ${row('Total Kas Keluar', -pl.cashOut)}
          ${row('<strong>Arus Kas Bersih</strong>', pl.cashIn - pl.cashOut, 'total')}
          <h3 class="mt">Posisi Keuangan Saat Ini</h3>
          ${row('Saldo Kas', balance())}
          ${row('Piutang', outstanding('receivable'))}
          ${row('Nilai Persediaan Barang', inventoryValue())}
          ${row('<strong>Total Aset</strong>', balance() + outstanding('receivable') + inventoryValue(), 'total')}
          ${row('Utang', -outstanding('payable'))}
          ${row('<strong>Kekayaan Bersih (Ekuitas)</strong>', balance() + outstanding('receivable') + inventoryValue() - outstanding('payable'), 'total')}
        </div>

        <div class="card" style="grid-column:1/-1" id="trendCard"></div>
        <div class="card" style="grid-column:1/-1" id="anaCard"></div>`;
      drawTrend(from, to);
      drawAna(from, to, pl);

      $('#plCsv').onclick = () => {
        const rows = [['Laporan Laba Rugi', (from || 'awal') + ' s/d ' + (to || 'sekarang')], ['Penjualan', pl.grossSales], ['Retur Penjualan', -pl.salesReturns], ['Pendapatan Penjualan Bersih', pl.revenue], ['HPP', -pl.cogs], ['Laba Kotor', pl.gross]];
        Object.entries(pl.otherIncome).forEach(([k, v]) => rows.push([k, v]));
        Object.entries(pl.expenses).forEach(([k, v]) => rows.push([k, -v]));
        if (pl.stockDiff) rows.push(['Selisih Stok', pl.stockDiff]);
        rows.push(['Laba Bersih', pl.net]);
        downloadFile('laba-rugi.csv', toCSV(rows), 'text/csv');
      };
    };

    $('#preset').addEventListener('change', setPreset);
    ['from', 'to'].forEach((id) => $('#' + id).addEventListener('input', () => { $('#preset').value = 'custom'; draw(); }));
    draw();
  }

  // =========================================================
  // PENGATURAN
  // =========================================================
  function imageField(key, label, value, hint, withWhiteOption) {
    return `<div class="image-field" data-key="${key}">
      <label>${label}</label>
      <div class="image-row">
        <div class="image-box ${key === 'signImage' ? 'wide' : ''}">${value ? `<img src="${value}" alt="">` : '<span class="muted">belum ada</span>'}</div>
        <div class="image-actions">
          <label class="btn btn-sm" style="margin:0;color:var(--text)">${value ? 'Ganti' : 'Unggah'} gambar<input type="file" accept="image/*" id="file-${key}" hidden></label>
          ${value ? `<button type="button" class="btn btn-sm" id="rm-${key}">Hapus</button>` : ''}
          ${withWhiteOption ? `<label style="display:flex;gap:6px;align-items:center;margin:0;font-size:12px"><input type="checkbox" id="rmWhite-${key}" checked style="width:auto">Hapus latar putih</label>` : ''}
        </div>
      </div>
      <div class="muted" style="font-size:12px;margin-top:4px">${hint}</div>
    </div>`;
  }

  function bindImageField(root, key, maxW, maxH, removeWhite) {
    const input = $('#file-' + key, root);
    input.onchange = async () => {
      try {
        const rw = typeof removeWhite === 'function' ? removeWhite() : removeWhite;
        const old = state.settings[key];
        state.settings[key] = await loadImage(input.files[0], maxW, maxH, rw);
        if (!save()) { state.settings[key] = old; return; }
        render(); toast('Gambar disimpan');
      } catch (err) { toast(err.message, 'error'); }
    };
    const rm = $('#rm-' + key, root);
    if (rm) rm.onclick = () => { state.settings[key] = ''; save(); render(); toast('Gambar dihapus'); };
  }

  function renderSettings(el) {
    const s = state.settings;
    el.innerHTML = `
      <div class="grid grid-2">
        ${usersCard()}
        <div class="card">
          <h3>Profil Bisnis</h3>
          <form id="profile" class="form-grid">
            <div class="full"><label>Nama Bisnis</label><input name="name" value="${esc(s.name)}" required></div>
            <div class="full"><label>Alamat</label><input name="address" value="${esc(s.address)}"></div>
            <div class="full"><label>Telepon Bisnis</label><input name="phone" value="${esc(s.phone)}"></div>
            <div class="full form-actions"><button class="btn btn-primary">Simpan Profil</button></div>
          </form>
          ${imageField('logo', 'Logo Bisnis', s.logo, 'Dipakai di sidebar, faktur, dan kop surat tagihan. PNG/JPG; latar transparan paling bagus. Gambar otomatis diperkecil.')}
        </div>
        <div class="card">
          <h3>📱 Pengingat WhatsApp</h3>
          <form id="wa" class="form-grid">
            <div class="full"><label>No. WhatsApp Anda (untuk ringkasan jatuh tempo)</label><input name="ownerWa" type="tel" value="${esc(s.ownerWa)}" placeholder="08xx..."></div>
            <div class="full"><label>Info Pembayaran (rekening / e-wallet)</label><textarea name="payInfo" rows="2" placeholder="mis. BCA 1234567890 a.n. Toko Sumber Rejeki">${esc(s.payInfo)}</textarea></div>
            <div class="full"><label>Template Pesan Pengingat</label><textarea name="waTemplate" rows="9">${esc(s.waTemplate)}</textarea>
              <div class="muted" style="font-size:12px;margin-top:4px">Kode yang bisa dipakai: <code>{nama}</code> <code>{bisnis}</code> <code>{rincian}</code> <code>{total_sisa}</code> <code>{no}</code> <code>{jatuh_tempo}</code> <code>{info_bayar}</code> <code>{telepon}</code></div></div>
            <div class="full"><label>Contoh pesan</label><pre id="waPreview" style="white-space:pre-wrap;background:#ecfdf5;border:1px solid #bbf7d0;border-radius:8px;padding:10px;margin:0;font:inherit;font-size:13px"></pre></div>
            <div class="full form-actions"><button type="button" class="btn" id="waReset">Kembalikan Template Awal</button><button class="btn btn-primary">Simpan</button></div>
          </form>
        </div>
        <div class="card">
          <h3>🧾 Kasir &amp; Struk</h3>
          <form id="receipt" class="form-grid">
            <div><label>Lebar kertas struk</label><select name="receiptWidth">
              <option value="58" ${Number(s.receiptWidth) !== 80 ? 'selected' : ''}>58 mm</option><option value="80" ${Number(s.receiptWidth) === 80 ? 'selected' : ''}>80 mm</option></select></div>
            <div><label>&nbsp;</label><label style="display:flex;gap:8px;align-items:center;color:var(--text);margin:0"><input type="checkbox" name="receiptLogo" ${s.receiptLogo ? 'checked' : ''} style="width:auto">Tampilkan logo di struk</label></div>
            <div class="full"><label>Catatan kaki struk</label><textarea name="receiptFooter" rows="2">${esc(s.receiptFooter)}</textarea></div>
            <div class="full"><label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" name="autoPrintReceipt" ${s.autoPrintReceipt ? 'checked' : ''} style="width:auto">Langsung buka jendela cetak setelah pembayaran</label></div>
            <div class="full"><label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" name="requireShift" ${s.requireShift ? 'checked' : ''} style="width:auto">Wajib buka shift (modal laci) sebelum transaksi di kasir</label></div>
            <div class="full muted" style="font-size:12px">Saat mencetak, pilih printer thermal Anda dan atur <strong>margin: tidak ada</strong>. Ukuran kertas otomatis mengikuti lebar di atas.</div>
            <div class="full form-actions"><button type="button" class="btn" id="testReceipt">Cetak Struk Uji</button><button class="btn btn-primary">Simpan</button></div>
          </form>
        </div>
        <div class="card">
          <h3>🖨 Surat Tagihan</h3>
          <form id="letter" class="form-grid">
            <div><label>Kota (untuk tanggal surat)</label><input name="city" value="${esc(s.city)}" placeholder="mis. Bandung"></div>
            <div><label>Batas waktu bayar (hari)</label><input name="letterDays" type="number" min="1" value="${num(s.letterDays) || 7}"></div>
            <div><label>Nama penanda tangan</label><input name="signName" value="${esc(s.signName)}"></div>
            <div><label>Jabatan</label><input name="signTitle" value="${esc(s.signTitle)}" placeholder="mis. Pemilik"></div>
            <div class="full">${imageField('signImage', 'Tanda Tangan / Cap (opsional)', s.signImage, 'Foto tanda tangan di kertas putih; latar putih otomatis dihapus. Jika kosong, surat ditandatangani manual setelah dicetak.', true)}</div>
            <div class="full muted" style="font-size:12px">Kop surat memakai logo, nama, alamat, dan telepon dari Profil Bisnis. Info rekening diambil dari pengaturan WhatsApp. Nomor surat otomatis: 001/ST/bulan romawi/tahun.</div>
            <div class="full form-actions"><button class="btn btn-primary">Simpan</button></div>
          </form>
        </div>
        <div class="card">
          <h3>💳 Kebijakan Kredit Pelanggan</h3>
          <form id="credit" class="form-grid">
            <div class="full"><label>Batas kredit default untuk pelanggan (Rp)</label><input name="defaultCreditLimit" type="number" min="0" step="any" value="${num(s.defaultCreditLimit) || ''}" placeholder="kosong / 0 = tanpa batas">
              <div class="muted" style="font-size:12px;margin-top:4px">Berlaku untuk pelanggan yang belum diberi batas khusus. Batas khusus diatur di Piutang → Pelanggan &amp; Limit.</div></div>
            <div class="full"><label>Jika penjualan tempo melebihi batas</label><select name="creditMode">
              <option value="block" ${s.creditMode === 'block' ? 'selected' : ''}>Tolak transaksi</option>
              <option value="warn" ${s.creditMode === 'warn' ? 'selected' : ''}>Beri peringatan, boleh dilanjutkan</option></select></div>
            <div class="full"><label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" name="blockOverdue" ${s.blockOverdue ? 'checked' : ''} style="width:auto">
              Terapkan juga untuk pelanggan yang masih punya tagihan terlambat</label></div>
            <div class="full form-actions"><button class="btn btn-primary">Simpan Kebijakan</button></div>
          </form>
        </div>
        <div class="card">
          <h3>Kategori Keuangan</h3>
          <form id="cats" class="form-grid">
            <div class="full"><label>Kategori Pemasukan (satu per baris)</label><textarea name="inc" rows="4">${esc(s.incomeCategories.join('\n'))}</textarea></div>
            <div class="full"><label>Kategori Pengeluaran (satu per baris)</label><textarea name="exp" rows="6">${esc(s.expenseCategories.join('\n'))}</textarea></div>
            <div class="full form-actions"><button class="btn btn-primary">Simpan Kategori</button></div>
          </form>
        </div>
        <div class="card">
          <h3>📲 Aplikasi &amp; Penyimpanan</h3>
          <div class="report-row"><span>Status</span><span>${isStandalone() ? '<span class="badge badge-green">Terpasang sebagai aplikasi</span>' : app.installEvt ? '<span class="badge badge-blue">Bisa dipasang</span>' : '<span class="badge badge-gray">Dibuka di browser</span>'}</span></div>
          <div class="report-row"><span>Bisa dipakai tanpa internet</span><span>${navigator.serviceWorker && navigator.serviceWorker.controller ? '<span class="badge badge-green">Siap offline</span>' : /^https?:$/.test(location.protocol) ? '<span class="badge badge-yellow">Muat ulang sekali saat online</span>' : '<span class="badge badge-gray">Perlu dibuka lewat alamat web (https)</span>'}</span></div>
          <div class="report-row"><span>Penyimpanan permanen</span><span>${app.persisted ? '<span class="badge badge-green">Dilindungi</span>' : app.persisted === false ? '<span class="badge badge-yellow">Belum dijamin browser</span>' : '<span class="muted">—</span>'}</span></div>
          <div class="report-row"><span>Ukuran data</span><span>${fmtBytes(dataBytes())} <span class="muted">dari ± 5 MB</span></span></div>
          <div class="storage-bar"><span style="width:${Math.min(100, (dataBytes() / (5 * 1048576)) * 100).toFixed(1)}%" class="${dataBytes() > 4 * 1048576 ? 'warn' : ''}"></span></div>
          <div class="report-row"><span>Backup terakhir</span><span>${lastBackup() ? fmtDate(lastBackup().slice(0, 10)) + ` <span class="muted">(${backupAge() === 0 ? 'hari ini' : fmtNum(backupAge()) + ' hari lalu'})</span>` : '<span class="text-red">belum pernah</span>'}</span></div>
          ${!isStandalone() ? `<div class="toolbar mt" style="margin-bottom:0"><button class="btn btn-primary" id="installApp">📲 Pasang Aplikasi</button></div>
          <p class="muted" style="font-size:12px;margin:8px 0 0">${isIOS() ? 'iPhone/iPad: buka di Safari → tombol Bagikan (⬆) → <em>Tambah ke Layar Utama</em>.' : 'Android/Chrome/Edge: tombol di atas, atau menu ⋮ → <em>Instal aplikasi</em>.'} Setelah terpasang, aplikasi terbuka seperti aplikasi biasa dan tetap jalan saat offline. Data hanya ada di perangkat ini — pindahkan antar-perangkat dengan Backup &amp; Pulihkan.</p>` : ''}
        </div>
        ${can('system') ? `<div class="card">
          <h3>Backup &amp; Pemulihan Data</h3>
          <p class="muted">Data tersimpan di browser ini. Lakukan backup secara berkala agar data tidak hilang.</p>
          <div class="toolbar">
            <button class="btn btn-primary" id="backup">⬇ Download Backup (JSON)</button>
            <label class="btn" style="margin:0;color:var(--text)">⬆ Pulihkan dari Backup<input type="file" id="restore" accept=".json,application/json" hidden></label>
          </div>
        </div>
        <div class="card">
          <h3>Data Contoh &amp; Reset</h3>
          <p class="muted">Isi data contoh untuk mencoba fitur, atau hapus semua data untuk memulai dari awal.</p>
          <div class="toolbar">
            <button class="btn" id="demo">Isi Data Contoh</button>
            <button class="btn btn-danger" id="reset">Hapus Semua Data</button>
          </div>
        </div>` : ''}
      </div>`;
    bindUsersCard(el);

    bindImageField(el, 'logo', 512, 512, false);
    bindImageField(el, 'signImage', 600, 240, () => $('#rmWhite-signImage', el).checked);
    $('#profile').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      Object.assign(s, { name: fd.name.trim(), address: fd.address.trim(), phone: fd.phone.trim() });
      save(); render(); toast('Profil disimpan');
    };
    const waPreview = () => {
      const sample = [{ no: 'INV-' + today().slice(0, 7).replace('-', '') + '-0001', total: 450000, payments: [{ amount: 150000 }], dueDate: addDays(today(), -3) }];
      const fd = Object.fromEntries(new FormData($('#wa')));
      const keep = { payInfo: s.payInfo };
      s.payInfo = fd.payInfo.trim();
      $('#waPreview').textContent = reminderText('Bu Siti', sample, fd.waTemplate);
      s.payInfo = keep.payInfo;
    };
    waPreview();
    $('#wa').addEventListener('input', waPreview);
    $('#waReset').onclick = () => { $('#wa [name=waTemplate]').value = DEFAULT_WA_TEMPLATE; waPreview(); };
    $('#wa').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      if (fd.ownerWa && !validPhone(normPhone(fd.ownerWa))) return toast('Nomor WhatsApp tidak valid.', 'error');
      Object.assign(s, { ownerWa: normPhone(fd.ownerWa), payInfo: fd.payInfo.trim(), waTemplate: fd.waTemplate.trim() || DEFAULT_WA_TEMPLATE });
      save(); render(); toast('Pengaturan WhatsApp disimpan');
    };
    $('#receipt').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      Object.assign(s, { receiptWidth: Number(fd.receiptWidth), receiptLogo: !!fd.receiptLogo, receiptFooter: fd.receiptFooter.trim(), autoPrintReceipt: !!fd.autoPrintReceipt, requireShift: !!fd.requireShift });
      save(); render(); toast('Pengaturan struk disimpan');
    };
    $('#testReceipt').onclick = () => {
      const fd = Object.fromEntries(new FormData($('#receipt')));
      const keep = { ...s };
      Object.assign(s, { receiptWidth: Number(fd.receiptWidth), receiptLogo: !!fd.receiptLogo, receiptFooter: fd.receiptFooter.trim() });
      const html = receiptHTML({ no: 'INV-UJI-0001', date: today(), time: '12:00', party: '', subtotal: 25000, discount: 0, total: 25000, method: 'Tunai',
        cash: { received: 50000, change: 25000 }, items: [{ name: 'Contoh Barang A', qty: 2, price: 7500 }, { name: 'Contoh Barang B dengan nama panjang', qty: 1, price: 10000 }] });
      Object.assign(s, keep);
      printReceipt(html);
    };
    $('#letter').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      Object.assign(s, { city: fd.city.trim(), signName: fd.signName.trim(), signTitle: fd.signTitle.trim(), letterDays: Math.max(1, num(fd.letterDays) || 7) });
      save(); render(); toast('Pengaturan surat disimpan');
    };
    $('#credit').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      Object.assign(s, { defaultCreditLimit: Math.max(0, num(fd.defaultCreditLimit)), creditMode: fd.creditMode, blockOverdue: !!fd.blockOverdue });
      save(); render(); toast('Kebijakan kredit disimpan');
    };
    $('#cats').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const parse = (v, must) => [...new Set([must, ...v.split('\n').map((x) => x.trim()).filter(Boolean)])];
      s.incomeCategories = parse(fd.inc, CAT_SALE);
      s.expenseCategories = parse(fd.exp, CAT_PURCHASE);
      save(); render(); toast('Kategori disimpan');
    };
    if ($('#installApp')) $('#installApp').onclick = () => installApp();
    if (!can('system')) return;
    $('#backup').onclick = () => { downloadFile('backup-bisnis-' + today() + '.json', JSON.stringify(state, null, 2), 'application/json'); localStorage.setItem(BACKUP_KEY, new Date().toISOString()); logAct('Download backup data'); save(); render(); };
    $('#restore').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (!Array.isArray(data.products) || !Array.isArray(data.transactions)) throw new Error('format');
          if (!confirm('Data saat ini akan diganti dengan isi backup. Lanjutkan?')) return;
          logAct('Memulihkan data dari backup ' + file.name);
          const keepLogs = state.logs;
          state = migrate(data);
          state.logs = (state.logs.length ? state.logs : keepLogs);
          logAct('Data dipulihkan dari backup ' + file.name);
          save(); render(); toast('Data berhasil dipulihkan');
        } catch (err) { toast('File backup tidak valid.', 'error'); }
      };
      reader.readAsText(file);
    };
    $('#reset').onclick = () => {
      if (!confirm('Semua data akan dihapus permanen. Yakin?')) return;
      state = structuredClone(DEFAULT_STATE);
      sessionStorage.removeItem(USER_KEY);
      save(); render(); toast('Semua data dihapus');
    };
    $('#demo').onclick = () => {
      if ((state.products.length || state.transactions.length) && !confirm('Data contoh akan menggantikan data saat ini. Lanjutkan?')) return;
      const keep = { users: state.users, recovery: state.recovery, logs: state.logs, autoLockMin: state.settings.autoLockMin };
      seedDemo();
      Object.assign(state, { users: keep.users, recovery: keep.recovery, logs: keep.logs });
      state.settings.autoLockMin = keep.autoLockMin;
      logAct('Mengisi data contoh');
      save(); render(); toast('Data contoh ditambahkan');
    };
  }

  function seedDemo() {
    state = structuredClone(DEFAULT_STATE);
    state.settings.name = 'Toko Sumber Rejeki';
    state.settings.address = 'Jl. Merdeka No. 10, Bandung';
    state.settings.phone = '0812-3456-7890';
    state.settings.payInfo = 'BCA 1234567890 a.n. Toko Sumber Rejeki';
    [['Warung Maju', '081211112222'], ['Warung Berkah', '081333334444'], ['Pak Rahmat', '085655556666'], ['Bu Siti', '081277778888']]
      .forEach(([n, p]) => setPhone(n, p));
    state.settings.city = 'Bandung';
    state.settings.signName = 'Hendra Wijaya';
    state.settings.signTitle = 'Pemilik';
    setAddress('Warung Berkah', 'Jl. Cihampelas No. 45\nBandung 40131');
    setAddress('Warung Maju', 'Jl. Dago No. 12, Bandung');
    setCreditLimit('Warung Maju', 2500000);
    setCreditLimit('Warung Berkah', 1000000);
    setCreditLimit('Bu Siti', 0);
    state.settings.defaultCreditLimit = 500000;
    const items = [
      ['BRG-0001', 'Beras Premium 5kg', 'Sembako', 'karung', 62000, 72000, 5],
      ['BRG-0002', 'Minyak Goreng 2L', 'Sembako', 'botol', 31000, 36000, 10],
      ['BRG-0003', 'Gula Pasir 1kg', 'Sembako', 'kg', 14500, 17000, 10],
      ['BRG-0004', 'Kopi Bubuk 200g', 'Minuman', 'bungkus', 18000, 24000, 8],
      ['BRG-0005', 'Teh Celup isi 25', 'Minuman', 'kotak', 6500, 9000, 8],
      ['BRG-0006', 'Mie Instan Goreng', 'Makanan', 'pcs', 2800, 3500, 40],
      ['BRG-0007', 'Sabun Mandi', 'Kebutuhan Rumah', 'pcs', 3500, 5000, 15],
      ['BRG-0008', 'Deterjen 800g', 'Kebutuhan Rumah', 'bungkus', 17000, 21000, 6],
    ];
    items.forEach(([sku, name, category, unit, buyPrice, sellPrice, minStock]) =>
      state.products.push({ id: uid(), sku, name, category, unit, buyPrice, sellPrice, stock: 0, minStock }));
    ['8991001000011', '8991001000028', '8991001000035', '8991001000042', '8991001000059', '8991001000066', '8991001000073', '8991001000080']
      .forEach((b, i) => (state.products[i].barcode = b));
    // contoh satuan bertingkat
    state.products[5].units = [{ name: 'dus', factor: 40, price: 120000, barcode: '8991001000967' }];
    state.products[1].units = [{ name: 'dus', factor: 6, price: 204000 }];
    state.products[6].units = [{ name: 'pak', factor: 6, price: 27000 }, { name: 'dus', factor: 72, price: 300000 }];
    // contoh harga grosir
    state.products[1].tiers = [{ min: 6, price: 35000 }, { min: 12, price: 34000 }];
    state.products[2].tiers = [{ min: 10, price: 16000 }];
    state.products[5].tiers = [{ min: 10, price: 3300 }, { min: 40, price: 3100 }];
    state.products[6].tiers = [{ min: 12, price: 4500 }];
    // contoh promo
    const pr = (o) => Object.assign({ id: uid(), scope: 'all', cats: [], pids: [], start: '', end: '', days: [], timeFrom: '', timeTo: '', code: '', active: true }, o);
    state.promos = [
      pr({ name: 'Diskon Minuman 5%', type: 'pct', value: 5, scope: 'cat', cats: ['Minuman'] }),
      pr({ name: 'Belanja 150rb Hemat', type: 'min', minTotal: 150000, mode: 'rp', value: 5000 }),
      pr({ name: 'Voucher Member', type: 'min', minTotal: 50000, mode: 'pct', value: 10, maxDisc: 10000, code: 'MEMBER10' }),
    ];

    const d = new Date();
    const dateAt = (monthsAgo, day) => {
      const x = new Date(d.getFullYear(), d.getMonth() - monthsAgo, Math.min(day, 28));
      if (x > d) x.setTime(d.getTime());
      return x.getFullYear() + '-' + pad(x.getMonth() + 1, 2) + '-' + pad(x.getDate(), 2);
    };

    addTransaction({ date: dateAt(5, 1), type: 'income', category: 'Modal Masuk', amount: 25000000, note: 'Modal awal usaha' });

    const makeInvoice = (src, date, party, its, opts) => {
      const isSale = src === 'sale';
      state.counters[src]++;
      const no = (isSale ? 'INV-' : 'PO-') + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters[src]);
      const total = its.reduce((x, i) => x + i.qty * i.price, 0);
      const inv = { id: uid(), no, date, party, items: its, subtotal: total, discount: 0, total,
        method: opts.credit ? 'Tempo' : (isSale ? 'Tunai' : 'Transfer'), dueDate: opts.credit ? addDays(date, opts.days) : '', note: '', payments: [], warehouseId: opts.wh || 'main' };
      (isSale ? state.sales : state.purchases).push(inv);
      const paidNow = opts.credit ? Math.round(total * (opts.dp || 0)) : total;
      if (paidNow > 0) recordPayment(src, inv, { date, amount: paidNow, method: inv.method === 'Tempo' ? 'Transfer' : inv.method,
        note: (paidNow < total ? 'Uang muka ' : (isSale ? 'Penjualan ' : 'Pembelian ')) + no + (party ? ' — ' + party : '') });
      return inv;
    };
    // Dua lokasi: barang dibeli ke gudang, lalu dipindah ke toko untuk dijual
    state.warehouses = [
      { id: 'main', name: 'Gudang Utama', code: 'GDG', address: 'Jl. Merdeka No. 10 (belakang)', isDefault: true },
      { id: 'toko', name: 'Toko Depan', code: 'TKO', address: 'Jl. Merdeka No. 10', isDefault: false },
    ];
    state.settings.posWarehouse = 'toko';
    state.products.forEach((p) => { p.stocks = { main: 0 }; });
    const buy = (date, party, lines, opts) => {
      const its = lines.map(([idx, qty]) => {
        const p = state.products[idx];
        changeStock(p, 'main', qty);
        addMovement(p.id, 'in', qty, date, '', 'Pembelian dari ' + party, 'main');
        return { productId: p.id, name: p.name, unit: p.unit, qty, price: p.buyPrice };
      });
      const inv = makeInvoice('purchase', date, party, its, opts || {});
      state.movements.filter((m) => m.date === date && !m.ref).forEach((m) => (m.ref = inv.no));
    };
    const sell = (date, party, lines, opts) => {
      const its = lines.filter(([idx, qty]) => stockAt(state.products[idx], 'toko') >= qty).map(([idx, qty]) => {
        const p = state.products[idx];
        changeStock(p, 'toko', -qty);
        addMovement(p.id, 'out', qty, date, '', 'Penjualan' + (party ? ' ke ' + party : ''), 'toko');
        const price = priceFor(p, qty);
        return Object.assign({ productId: p.id, name: p.name, unit: p.unit, qty, price, cost: p.buyPrice }, price < p.sellPrice ? { listPrice: p.sellPrice } : {});
      });
      if (!its.length) return;
      const inv = makeInvoice('sale', date, party, its, Object.assign({ wh: 'toko' }, opts || {}));
      state.movements.filter((m) => m.date === date && !m.ref).forEach((m) => (m.ref = inv.no));
    };

    // generator acak sederhana yang deterministik
    let seed = 7;
    const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
    const target = [60, 70, 80, 50, 50, 900, 60, 12];
    const customers = ['', '', 'Bu Siti', 'Pak Budi', 'Warung Maju', 'Bu Ani', 'Warung Berkah'];
    for (let mo = 5; mo >= 0; mo--) {
      const restock = target.map((t, idx) => [idx, t - state.products[idx].stock]).filter(([, q]) => q > 0);
      if (restock.length) buy(dateAt(mo, 1), 'CV Grosir Jaya', restock, mo <= 2 ? { credit: true, days: 30, dp: 0.5 } : {});
      // pindahkan sebagian besar stok gudang ke toko
      const moves = state.products.map((p) => ({ productId: p.id, qty: Math.floor(stockAt(p, 'main') * 0.8) })).filter((x) => x.qty > 0);
      if (moves.length) createTransfer(dateAt(mo, 1), 'main', 'toko', moves, 'Isi ulang toko');
      for (let day = 2; day <= 28; day++) {
        if (mo === 0 && day > d.getDate()) break;
        const a = rnd(5), b = 5 + rnd(3) === 5 ? 6 : 7;
        const cust = customers[rnd(customers.length)];
        const credit = cust.startsWith('Warung');
        sell(dateAt(mo, day), cust, [[a, 2 + rnd(4)], [(a + 2) % 5, 2 + rnd(3)], [5, 15 + rnd(20)], [b, 1 + rnd(3)]], credit ? { credit: true, days: 14 } : {});
      }
      addTransaction({ date: dateAt(mo, 5), type: 'expense', category: 'Sewa', amount: 1000000, note: 'Sewa ruko' });
      addTransaction({ date: dateAt(mo, 8), type: 'expense', category: 'Listrik & Air', amount: 275000, note: 'Tagihan listrik & air' });
      if (mo > 0 || d.getDate() >= 25) addTransaction({ date: dateAt(mo, 25), type: 'expense', category: 'Gaji Karyawan', amount: 1500000, note: 'Gaji 1 karyawan' });
      if (mo % 2 === 0) addTransaction({ date: dateAt(mo, 15), type: 'expense', category: 'Transportasi', amount: 150000, note: 'Ongkos kirim barang' });
    }

    // Pelunasan tempo yang sudah lewat (sebagian pelanggan sengaja dibiarkan terlambat)
    const t = today();
    state.sales.filter((x) => x.dueDate).forEach((x, i) => {
      const payDate = addDays(x.dueDate, -1 - (i % 4));
      if (payDate <= t && i % 7 !== 3) recordPayment('sale', x, { date: payDate, amount: remainingOf(x), method: 'Transfer' });
    });
    state.purchases.filter((x) => x.dueDate).forEach((x) => {
      const payDate = addDays(x.dueDate, -3);
      if (payDate <= t) recordPayment('purchase', x, { date: payDate, amount: remainingOf(x), method: 'Transfer' });
    });

    // Contoh retur
    const lastOf = (list, pred) => list.filter(pred).sort((x, y) => y.date.localeCompare(x.date))[0];
    const credSale = lastOf(state.sales, (x) => remainingOf(x) > 0 && x.date < t);
    if (credSale) createReturn('sale', credSale, { date: [addDays(credSale.date, 2), t].sort()[0], items: [{ line: 0, qty: 1 }], restock: true, warehouseId: 'toko', reason: 'Kemasan sobek, ditukar' });
    const cashSale = lastOf(state.sales, (x) => !x.party && x.items.length > 1 && x.date < addDays(t, -6));
    if (cashSale) createReturn('sale', cashSale, { date: addDays(cashSale.date, 1), items: [{ line: 1, qty: 1 }], restock: false, warehouseId: 'toko', reason: 'Rusak / kedaluwarsa', method: 'Tunai' });
    const po = lastOf(state.purchases, () => true);
    const poLine = po && po.items.findIndex((i) => stockAt(product(i.productId), 'main') >= 2);
    if (po && poLine >= 0) createReturn('purchase', po, { date: addDays(po.date, 3), items: [{ line: poLine, qty: 2 }], reason: 'Barang cacat dari pemasok', method: 'Transfer' });

    // Contoh stok opname: satu selesai (bulan lalu, toko), satu draft (gudang)
    const mkOpname = (date, wh, counts) => {
      state.counters.opname = (state.counters.opname || 0) + 1;
      const o = { id: uid(), no: 'SO-' + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.opname), date, warehouseId: wh, category: '', note: wh === 'toko' ? 'Opname akhir bulan' : 'Cek gudang', status: 'draft',
        items: state.products.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ productId: p.id, name: p.name, sku: p.sku, unit: p.unit, system: stockAt(p, wh), counted: '' })) };
      o.items.forEach((i, k) => { if (k < counts.length && counts[k] !== null) i.counted = Math.max(0, i.system + counts[k]); });
      state.opnames.push(o);
      return o;
    };
    const opDate = addDays(dateAt(0, 1), -1);
    if (opDate <= t) applyOpname(mkOpname(opDate, 'toko', [-1, 0, 0, -1, -3, 0, 0, 1]));
    mkOpname(t, 'main', [0, 0, null, null, null, null, null, null]);

    // Catatan utang/piutang di luar faktur
    const addDebt = (kind, date, party, description, total, dueDate, cash) => {
      state.counters[kind]++;
      const dd = { id: uid(), kind, no: (kind === 'receivable' ? 'PIU-' : 'UTG-') + pad(state.counters[kind]), date, party, description, total, dueDate, payments: [], cash };
      state.debts.push(dd);
      if (cash) addTransaction({ date, type: kind === 'receivable' ? 'expense' : 'income', category: DEBT_CAT[kind].open, amount: total,
        note: (kind === 'receivable' ? 'Piutang ' : 'Utang ') + dd.no + ' — ' + party + ' (' + description + ')', ref: dd.id });
      return dd;
    };
    const loan = addDebt('payable', dateAt(5, 3), 'Bank BPR Sejahtera', 'Pinjaman modal usaha, cicilan 12 bulan', 12000000, addDays(dateAt(5, 3), 365), true);
    for (let mo = 4; mo >= 0; mo--) {
      const pd = dateAt(mo, 3);
      if (pd <= t) recordPayment('debt', loan, { date: pd, amount: 1000000, method: 'Transfer', note: 'Cicilan pinjaman bank' });
    }
    addDebt('receivable', dateAt(5, 1), 'Pak Rahmat', 'Saldo piutang lama (sebelum pakai aplikasi)', 750000, dateAt(4, 15), false);
    addDebt('receivable', dateAt(1, 20), 'Dodi (karyawan)', 'Kasbon karyawan', 500000, addDays(dateAt(1, 20), 45), true);
    // contoh member: beberapa penjualan tanpa nama pelanggan dijadikan belanja member
    state.members = [['Sari Wulandari', '6281234500011'], ['Andi Pratama', '6281234500022'], ['Rina Kusuma', '6281234500033']]
      .map(([name, phone]) => ({ id: uid(), code: nextMemberCode(), name, phone, joined: dateAt(3, 2), birth: '', note: '', active: true }));
    state.sales.filter((x) => !x.party).slice(-9).forEach((inv, k) => {
      const m = state.members[k % 3];
      Object.assign(inv, { memberId: m.id, party: m.name, pointsEarned: pointsEarnFor(inv.total) });
      bookInvoicePoints(inv);
    });
    // contoh tanggal kedaluwarsa: mie instan (ada yang lewat & segera), kopi (segera), teh (aman)
    const seedExp = (p, plan) => {
      p.trackExp = true;
      stockWhs(p).forEach((wh) => {
        let left = stockAt(p, wh);
        plan.forEach(([days, qty], k) => {
          const q = k === plan.length - 1 ? left : Math.min(left, qty);
          if (q > 0) state.batches.push({ id: uid(), productId: p.id, warehouseId: wh, exp: addDays(t, days), qty: q, date: addDays(t, -40), ref: '', src: 'manual' });
          left = round2(left - q);
        });
      });
    };
    seedExp(state.products[5], [[-3, 4], [18, 10], [160, 0]]);
    seedExp(state.products[3], [[12, 3], [210, 0]]);
    seedExp(state.products[4], [[300, 0]]);
    // contoh barang tidak laku: dibeli lama, belum pernah terjual
    const umb = { id: uid(), sku: 'BRG-0009', name: 'Payung Lipat', category: 'Kebutuhan Rumah', unit: 'pcs', buyPrice: 22000, sellPrice: 35000, stock: 0, stocks: {}, minStock: 2 };
    state.products.push(umb);
    changeStock(umb, defaultWh(), 18);
    addMovement(umb.id, 'in', 18, dateAt(4, 5), '', 'Stok awal', defaultWh());
    // contoh pesanan pembelian: satu selesai (dari pembelian terakhir), satu sebagian, satu terlambat, satu baru
    const mkOrder = (date, expected, supplier, wh, lines, extra) => {
      state.counters.order = (state.counters.order || 0) + 1;
      const o = Object.assign({ id: uid(), no: 'SP-' + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.order), date, expected, supplier, warehouseId: wh, note: '', by: 'Hendra',
        items: lines.map(([p, qty, unit, price]) => Object.assign({ productId: p.id, name: p.name, unit: unit || p.unit, qty, price }, unit && unit !== p.unit ? { factor: unitDef(p, unit).factor } : {})) }, extra);
      state.orders.push(o);
      return o;
    };
    const lastPo = state.purchases.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-1)[0];
    if (lastPo) {
      const o = mkOrder(addDays(lastPo.date, -3), lastPo.date, lastPo.party || 'Pemasok', lastPo.warehouseId, lastPo.items.map((i) => [product(i.productId), i.qty, i.unit, i.price]));
      lastPo.orderId = o.id;
    }
    const P = state.products;
    const part = mkOrder(addDays(t, -6), addDays(t, -2), 'CV Sumber Pangan', defaultWh(), [[P[0], 10, '', 62000], [P[2], 30, '', 14500]]);
    const rcv = commitInvoice('purchase', { date: addDays(t, -2), party: 'CV Sumber Pangan', items: [{ productId: P[0].id, qty: 10, price: 62000 }, { productId: P[2].id, qty: 12, price: 14500 }],
      discount: 0, method: 'Transfer', credit: false, warehouseId: defaultWh(), note: 'Penerimaan ' + part.no, extra: { orderId: part.id } });
    void rcv;
    mkOrder(addDays(t, -5), addDays(t, -1), 'PT Indofood Distributor', defaultWh(), [[P[5], 3, 'dus', 110000]], { note: 'Kirim pagi' });
    mkOrder(t, addDays(t, 4), 'UD Kopi Nusantara', defaultWh(), [[P[3], 24, '', 18000], [P[4], 20, '', 6500]]);
    save();
  }

  // ---------- Global events ----------
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (!$('#lock').hidden && $('#modal').hidden) {
      if (/^\d$/.test(e.key)) lockKey(e.key);
      else if (e.key === 'Backspace') lockKey('⌫');
      else if (e.key === 'Enter') lockKey('✓');
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && !$('#modal').hidden) {
      closeModal();
      if (currentPage() === 'kasir' && $('#posQ')) $('#posQ').focus();
      return;
    }
    if (currentPage() !== 'kasir' || !$('#modal').hidden) return;
    if (e.key === 'F2') { e.preventDefault(); $('#posQ').focus(); }
    if (e.key === 'F4') { e.preventDefault(); const c = $('#posCash'); if (c) c.focus(); }
    if (e.key === 'F9') { e.preventDefault(); const b = $('#posPay'); if (b && !b.disabled) b.click(); }
    if (e.key === 'F8') { e.preventDefault(); holdModal(); }
    if (e.key === 'F7') { e.preventDefault(); heldModal(); }
  });
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  window.addEventListener('hashchange', () => { closeModal(); render(); });
  let resizeT;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if ($('#trendCard') && renderReports.redrawTrend) renderReports.redrawTrend(); }, 150); });
  $('#todayLabel').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- Aplikasi terpasang (PWA), offline & penyimpanan ----------
  // Service worker hanya berjalan di http(s) (mis. GitHub Pages), bukan saat file dibuka langsung.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(() => { app.swReady = true; }).catch((e) => console.warn('SW', e)));
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); app.installEvt = e; $('#installBtn').hidden = false; if (currentPage() === 'pengaturan') render(); });
  window.addEventListener('appinstalled', () => { app.installEvt = null; $('#installBtn').hidden = true; toast('Aplikasi terpasang 🎉'); logAct('Memasang aplikasi di perangkat'); save(); });
  $('#installBtn').onclick = () => installApp();
  const netState = () => { $('#netBadge').hidden = navigator.onLine; };
  window.addEventListener('online', () => { netState(); toast('Kembali online'); });
  window.addEventListener('offline', () => { netState(); toast('Offline — aplikasi tetap bisa dipakai, data tersimpan di perangkat ini'); });
  netState();
  // minta browser tidak menghapus data otomatis saat ruang penyimpanan menipis
  if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then((p) => (p ? true : navigator.storage.persist())).then((p) => { app.persisted = !!p; }).catch(() => {});

  render();
})();
