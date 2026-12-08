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

  const DEFAULT_STATE = {
    settings: {
      name: 'Bisnis Saya',
      address: '',
      phone: '',
      incomeCategories: [CAT_SALE, 'Pendapatan Lain', 'Modal Masuk'],
      expenseCategories: [CAT_PURCHASE, 'Gaji Karyawan', 'Sewa', 'Listrik & Air', 'Transportasi', 'Pemasaran', 'Operasional Lain', 'Prive / Tarik Modal'],
    },
    products: [],
    movements: [],
    sales: [],
    purchases: [],
    transactions: [],
    counters: { sale: 0, purchase: 0 },
  };

  // ---------- State ----------
  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return Object.assign(structuredClone(DEFAULT_STATE), JSON.parse(raw));
    } catch (e) { console.error('Gagal memuat data', e); }
    return structuredClone(DEFAULT_STATE);
  }
  function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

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
  const product = (id) => state.products.find((p) => p.id === id);
  const pad = (n, l = 4) => String(n).padStart(l, '0');

  function toast(msg, type) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (type === 'error' ? ' error' : '');
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), 2600);
  }

  function openModal(title, html, onMount) {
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
  function toCSV(rows) {
    return rows.map((r) => r.map((c) => {
      const s = String(c ?? '');
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\n');
  }

  // ---------- Domain logic ----------
  function addMovement(productId, type, qty, date, ref, note) {
    state.movements.push({ id: uid(), date, productId, type, qty, ref: ref || '', note: note || '' });
  }

  function addTransaction(t) {
    const tx = Object.assign({ id: uid(), date: today(), note: '', ref: '' }, t);
    state.transactions.push(tx);
    return tx;
  }

  function balance() {
    return state.transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
  }

  function inventoryValue() {
    return state.products.reduce((s, p) => s + p.stock * p.buyPrice, 0);
  }

  function lowStock() {
    return state.products.filter((p) => p.stock <= p.minStock);
  }

  /** Ringkasan laba rugi untuk rentang tanggal (inklusif). */
  function profitLoss(from, to) {
    const inRange = (d) => (!from || d >= from) && (!to || d <= to);
    const sales = state.sales.filter((s) => inRange(s.date));
    const revenue = sales.reduce((s, x) => s + x.total, 0);
    const cogs = sales.reduce((s, x) => s + x.items.reduce((a, i) => a + i.cost * i.qty, 0), 0);
    const txs = state.transactions.filter((t) => inRange(t.date));
    const otherIncome = {};
    const expenses = {};
    txs.forEach((t) => {
      if (t.type === 'income' && t.category !== CAT_SALE && t.category !== 'Modal Masuk') {
        otherIncome[t.category] = (otherIncome[t.category] || 0) + t.amount;
      }
      if (t.type === 'expense' && t.category !== CAT_PURCHASE && t.category !== 'Prive / Tarik Modal') {
        expenses[t.category] = (expenses[t.category] || 0) + t.amount;
      }
    });
    const totalOther = Object.values(otherIncome).reduce((a, b) => a + b, 0);
    const totalExp = Object.values(expenses).reduce((a, b) => a + b, 0);
    const gross = revenue - cogs;
    const cashIn = txs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
    const cashOut = txs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
    return { revenue, cogs, gross, otherIncome, totalOther, expenses, totalExp, net: gross + totalOther - totalExp, salesCount: sales.length, cashIn, cashOut };
  }

  // ---------- Router ----------
  const pages = {
    dashboard: { title: 'Dashboard', render: renderDashboard },
    produk: { title: 'Data Barang', render: renderProducts },
    stok: { title: 'Mutasi Stok', render: renderStock },
    penjualan: { title: 'Penjualan', render: renderSales },
    pembelian: { title: 'Pembelian', render: renderPurchases },
    keuangan: { title: 'Kas & Keuangan', render: renderFinance },
    laporan: { title: 'Laporan', render: renderReports },
    pengaturan: { title: 'Pengaturan', render: renderSettings },
  };

  function currentPage() {
    const p = location.hash.replace('#', '');
    return pages[p] ? p : 'dashboard';
  }

  function render() {
    const key = currentPage();
    $('#pageTitle').textContent = pages[key].title;
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === key));
    $('#brandName').textContent = state.settings.name || 'Bisnis Saya';
    document.title = pages[key].title + ' · ' + (state.settings.name || 'Manajemen Bisnis');
    $('#content').innerHTML = '';
    pages[key].render($('#content'));
    $('#sidebar').classList.remove('open');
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

    const recent = [...state.transactions].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 6);

    el.innerHTML = `
      <div class="grid grid-4">
        <div class="card"><div class="stat-label">Saldo Kas</div><div class="stat-value ${balance() < 0 ? 'text-red' : ''}">${rupiah(balance())}</div><div class="stat-sub">Total kas saat ini</div></div>
        <div class="card"><div class="stat-label">Penjualan Bulan Ini</div><div class="stat-value">${rupiah(pl.revenue)}</div><div class="stat-sub">${pl.salesCount} transaksi</div></div>
        <div class="card"><div class="stat-label">Laba Bersih Bulan Ini</div><div class="stat-value ${pl.net < 0 ? 'text-red' : 'text-green'}">${rupiah(pl.net)}</div><div class="stat-sub">Laba kotor ${rupiah(pl.gross)}</div></div>
        <div class="card"><div class="stat-label">Nilai Persediaan</div><div class="stat-value">${rupiah(inventoryValue())}</div><div class="stat-sub">${state.products.length} jenis barang</div></div>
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
          <h3>⚠️ Stok Menipis (${low.length})</h3>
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
        <div class="toolbar"><h3 style="margin:0">Transaksi Kas Terakhir</h3><span class="spacer"></span><a class="btn btn-sm" href="#keuangan">Lihat semua</a></div>
        ${txTable(recent, false)}
      </div>`;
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
        <span class="spacer"></span>
        <button class="btn" id="exportBtn">⬇ Export CSV</button>
        <button class="btn btn-primary" id="addBtn">+ Tambah Barang</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>SKU</th><th>Nama Barang</th><th>Kategori</th><th class="num">Harga Beli</th><th class="num">Harga Jual</th><th class="num">Margin</th><th class="num">Stok</th><th class="num">Nilai Stok</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;

    const draw = () => {
      const q = $('#q').value.toLowerCase();
      const c = $('#cat').value;
      const sf = $('#stockFilter').value;
      const list = state.products.filter((p) =>
        (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)) &&
        (!c || p.category === c) &&
        (!sf || (sf === 'low' ? p.stock <= p.minStock : p.stock <= 0))
      ).sort((a, b) => a.name.localeCompare(b.name));
      $('#rows').innerHTML = list.length ? list.map((p) => {
        const margin = p.sellPrice ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
        const badge = p.stock <= 0 ? 'badge-red' : p.stock <= p.minStock ? 'badge-yellow' : 'badge-green';
        return `<tr>
          <td>${esc(p.sku)}</td><td><strong>${esc(p.name)}</strong></td><td>${esc(p.category) || '<span class="muted">-</span>'}</td>
          <td class="num">${rupiah(p.buyPrice)}</td><td class="num">${rupiah(p.sellPrice)}</td>
          <td class="num ${margin < 0 ? 'text-red' : ''}">${margin.toFixed(1)}%</td>
          <td class="num"><span class="badge ${badge}">${fmtNum(p.stock)} ${esc(p.unit)}</span></td>
          <td class="num">${rupiah(p.stock * p.buyPrice)}</td>
          <td class="actions">
            <button class="btn btn-sm" data-adj="${p.id}">Sesuaikan Stok</button>
            <button class="btn btn-sm" data-edit="${p.id}">Edit</button>
            <button class="btn btn-sm" data-del="${p.id}">Hapus</button>
          </td></tr>`;
      }).join('') : `<tr><td colspan="9" class="empty">${state.products.length ? 'Tidak ada barang yang cocok.' : 'Belum ada barang. Klik "+ Tambah Barang" untuk memulai.'}</td></tr>`;
    };
    draw();
    ['q', 'cat', 'stockFilter'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => productForm();
    $('#exportBtn').onclick = () => {
      const rows = [['SKU', 'Nama', 'Kategori', 'Satuan', 'Harga Beli', 'Harga Jual', 'Stok', 'Stok Minimum', 'Nilai Stok']];
      state.products.forEach((p) => rows.push([p.sku, p.name, p.category, p.unit, p.buyPrice, p.sellPrice, p.stock, p.minStock, p.stock * p.buyPrice]));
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
        if (!confirm(`Hapus barang "${p.name}"?`)) return;
        state.products = state.products.filter((x) => x.id !== p.id);
        state.movements = state.movements.filter((m) => m.productId !== p.id);
        save(); render(); toast('Barang dihapus');
      }
    };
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
        <div class="full"><label>Kategori</label><input name="category" value="${esc(p.category)}" list="catList"><datalist id="catList">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div><label>Harga Beli (modal)</label><input name="buyPrice" type="number" min="0" step="any" value="${p.buyPrice}"></div>
        <div><label>Harga Jual</label><input name="sellPrice" type="number" min="0" step="any" value="${p.sellPrice}"></div>
        ${isNew ? `<div><label>Stok Awal</label><input name="stock" type="number" min="0" step="any" value="0"></div>` : ''}
        <div><label>Stok Minimum (peringatan)</label><input name="minStock" type="number" min="0" step="any" value="${p.minStock}"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const sku = fd.sku.trim();
        if (state.products.some((x) => x.sku.toLowerCase() === sku.toLowerCase() && x.id !== p.id)) return toast('SKU sudah dipakai barang lain.', 'error');
        const data = { sku, name: fd.name.trim(), category: fd.category.trim(), unit: fd.unit.trim(), buyPrice: num(fd.buyPrice), sellPrice: num(fd.sellPrice), minStock: num(fd.minStock) };
        if (isNew) {
          const np = Object.assign({ id: uid(), stock: num(fd.stock) }, data);
          state.products.push(np);
          if (np.stock > 0) addMovement(np.id, 'in', np.stock, today(), '', 'Stok awal');
        } else {
          Object.assign(p, data);
        }
        save(); closeModal(); render(); toast('Barang disimpan');
      };
    });
  }

  function adjustForm(p) {
    openModal('Sesuaikan Stok: ' + p.name, `
      <form id="f" class="form-grid">
        <div class="full muted">Stok saat ini: <strong>${fmtNum(p.stock)} ${esc(p.unit)}</strong>. Gunakan untuk stok opname, barang rusak/hilang, atau koreksi.</div>
        <div><label>Jenis</label><select name="type">
          <option value="in">Tambah stok (+)</option><option value="out">Kurangi stok (−)</option><option value="set">Set stok fisik (opname)</option></select></div>
        <div><label>Jumlah</label><input name="qty" type="number" min="0" step="any" required></div>
        <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
        <div><label>Keterangan</label><input name="note" placeholder="mis. Barang rusak"></div>
        <div class="full form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
      </form>`, (root) => {
      $('#f', root).onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        let qty = num(fd.qty);
        let type = fd.type;
        if (type === 'set') {
          const diff = qty - p.stock;
          if (diff === 0) { closeModal(); return; }
          type = diff > 0 ? 'in' : 'out';
          qty = Math.abs(diff);
          fd.note = fd.note || 'Stok opname';
        }
        if (type === 'out' && qty > p.stock) return toast('Jumlah melebihi stok yang ada.', 'error');
        p.stock += type === 'in' ? qty : -qty;
        addMovement(p.id, type === 'in' ? 'adj-in' : 'adj-out', qty, fd.date, '', fd.note || 'Penyesuaian');
        save(); closeModal(); render(); toast('Stok diperbarui');
      };
    });
  }

  // =========================================================
  // MUTASI STOK
  // =========================================================
  function renderStock(el) {
    el.innerHTML = `
      <div class="toolbar">
        <select id="pf"><option value="">Semua barang</option>${state.products.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <select id="tf"><option value="">Semua jenis</option><option value="in">Masuk</option><option value="out">Keluar</option></select>
        <input type="date" id="from"><span class="muted">s/d</span><input type="date" id="to">
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Tanggal</th><th>Barang</th><th>Jenis</th><th class="num">Jumlah</th><th>Referensi</th><th>Keterangan</th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>`;
    const labels = { in: ['Masuk', 'badge-green'], out: ['Keluar', 'badge-red'], 'adj-in': ['Penyesuaian +', 'badge-blue'], 'adj-out': ['Penyesuaian −', 'badge-yellow'] };
    const draw = () => {
      const pf = $('#pf').value, tf = $('#tf').value, from = $('#from').value, to = $('#to').value;
      const list = state.movements.filter((m) =>
        (!pf || m.productId === pf) &&
        (!tf || m.type.endsWith(tf)) &&
        (!from || m.date >= from) && (!to || m.date <= to)
      ).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      $('#rows').innerHTML = list.length ? list.map((m) => {
        const p = product(m.productId);
        const [lbl, cls] = labels[m.type] || [m.type, ''];
        const sign = m.type.endsWith('in') ? '+' : '−';
        return `<tr><td>${fmtDate(m.date)}</td><td>${esc(p ? p.name : '(dihapus)')}</td><td><span class="badge ${cls}">${lbl}</span></td>
          <td class="num">${sign}${fmtNum(m.qty)} ${esc(p ? p.unit : '')}</td><td>${esc(m.ref) || '-'}</td><td>${esc(m.note)}</td></tr>`;
      }).join('') : '<tr><td colspan="6" class="empty">Belum ada mutasi stok.</td></tr>';
    };
    draw();
    ['pf', 'tf', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('input', draw));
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
        <thead><tr><th>No. Faktur</th><th>Tanggal</th><th>${isSale ? 'Pelanggan' : 'Pemasok'}</th><th class="num">Item</th><th class="num">Total</th>${isSale ? '<th class="num">Laba Kotor</th>' : ''}<th>Pembayaran</th><th></th></tr></thead>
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
        const profit = isSale ? s.total - s.items.reduce((a, i) => a + i.cost * i.qty, 0) : 0;
        return `<tr><td><strong>${esc(s.no)}</strong></td><td>${fmtDate(s.date)}</td><td>${esc(s.party) || '<span class="muted">Umum</span>'}</td>
          <td class="num">${s.items.length}</td><td class="num">${rupiah(s.total)}</td>
          ${isSale ? `<td class="num ${profit < 0 ? 'text-red' : 'text-green'}">${rupiah(profit)}</td>` : ''}
          <td><span class="badge badge-blue">${esc(s.method)}</span></td>
          <td class="actions"><button class="btn btn-sm" data-view="${s.id}">Lihat</button><button class="btn btn-sm" data-del="${s.id}">Hapus</button></td></tr>`;
      }).join('') : `<tr><td colspan="8" class="empty">Belum ada data ${isSale ? 'penjualan' : 'pembelian'}.</td></tr>`;
    };
    draw();
    ['q', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('input', draw));
    $('#addBtn').onclick = () => {
      if (!state.products.length) return toast('Tambahkan data barang terlebih dahulu.', 'error');
      invoiceForm(kind);
    };
    $('#exportBtn').onclick = () => {
      const rows = [['No', 'Tanggal', isSale ? 'Pelanggan' : 'Pemasok', 'Barang', 'Qty', 'Harga', 'Subtotal', 'Diskon Faktur', 'Total Faktur', 'Pembayaran']];
      filtered().forEach((s) => s.items.forEach((i, idx) => rows.push([s.no, s.date, s.party, i.name, i.qty, i.price, i.qty * i.price, idx === 0 ? s.discount : '', idx === 0 ? s.total : '', s.method])));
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

  function invoiceForm(kind) {
    const isSale = kind === 'sale';
    const productOptions = state.products.slice().sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.sku)}) — stok ${fmtNum(p.stock)}</option>`).join('');
    openModal(isSale ? 'Penjualan Baru' : 'Pembelian Baru', `
      <form id="f">
        <div class="form-grid">
          <div><label>Tanggal</label><input name="date" type="date" value="${today()}" required></div>
          <div><label>${isSale ? 'Pelanggan' : 'Pemasok'}</label><input name="party" placeholder="${isSale ? 'Umum' : 'Nama pemasok'}"></div>
        </div>
        <div class="table-wrap mt"><table class="items-table">
          <thead><tr><th style="width:45%">Barang</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th><th></th></tr></thead>
          <tbody id="items"></tbody>
        </table></div>
        <button type="button" class="btn btn-sm mt" id="addItem">+ Tambah baris</button>
        <div class="form-grid mt">
          <div><label>Diskon (Rp)</label><input name="discount" type="number" min="0" step="any" value="0"></div>
          <div><label>Metode Pembayaran</label><select name="method"><option>Tunai</option><option>Transfer</option><option>QRIS</option><option>Kartu</option></select></div>
          <div class="full"><label>Catatan</label><input name="note"></div>
        </div>
        <div class="totals">
          <div><span>Subtotal</span><span id="sub">Rp 0</span></div>
          <div class="grand"><span>Total</span><span id="grand">Rp 0</span></div>
        </div>
        <div class="form-actions"><button type="button" class="btn" data-close>Batal</button><button class="btn btn-primary">Simpan ${isSale ? 'Penjualan' : 'Pembelian'}</button></div>
      </form>`, (root) => {
      const tbody = $('#items', root);
      const addRow = () => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><select class="pid" required><option value="">— pilih barang —</option>${productOptions}</select></td>
          <td><input class="qty" type="number" min="0.01" step="any" value="1" style="width:80px" required></td>
          <td><input class="price" type="number" min="0" step="any" value="0" style="width:120px" required></td>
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
        $('#grand', root).textContent = rupiah(Math.max(0, sub - disc));
      };
      addRow();
      $('#addItem', root).onclick = () => { addRow(); recalc(); };
      tbody.addEventListener('change', (e) => {
        if (e.target.classList.contains('pid')) {
          const p = product(e.target.value);
          const priceInput = $('.price', e.target.closest('tr'));
          priceInput.value = p ? (isSale ? p.sellPrice : p.buyPrice) : 0;
        }
        recalc();
      });
      tbody.addEventListener('input', recalc);
      tbody.addEventListener('click', (e) => {
        if (e.target.classList.contains('rm')) {
          if ($$('tr', tbody).length > 1) e.target.closest('tr').remove();
          recalc();
        }
      });
      $('[name=discount]', root).addEventListener('input', recalc);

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
          const cur = map.get(pid);
          if (cur && cur.price === price) cur.qty += qty;
          else map.set(cur ? pid + uid() : pid, { productId: pid, qty, price });
        });
        const items = [...map.values()];
        if (!items.length) return toast('Tambahkan minimal satu barang.', 'error');

        if (isSale) {
          const need = {};
          items.forEach((i) => (need[i.productId] = (need[i.productId] || 0) + i.qty));
          for (const pid in need) {
            const p = product(pid);
            if (need[pid] > p.stock) return toast(`Stok "${p.name}" tidak cukup (tersisa ${fmtNum(p.stock)}).`, 'error');
          }
        }

        const sub = items.reduce((a, i) => a + i.qty * i.price, 0);
        const discount = Math.min(num(fd.discount), sub);
        const total = sub - discount;
        const counterKey = isSale ? 'sale' : 'purchase';
        state.counters[counterKey] = (state.counters[counterKey] || 0) + 1;
        const ym = fd.date.slice(0, 7).replace('-', '');
        const no = (isSale ? 'INV-' : 'PO-') + ym + '-' + pad(state.counters[counterKey]);
        const id = uid();

        const finalItems = items.map((i) => {
          const p = product(i.productId);
          const item = { productId: p.id, name: p.name, unit: p.unit, qty: i.qty, price: i.price };
          if (isSale) {
            item.cost = p.buyPrice; // HPP saat transaksi
            p.stock -= i.qty;
            addMovement(p.id, 'out', i.qty, fd.date, no, 'Penjualan' + (fd.party ? ' ke ' + fd.party : ''));
          } else {
            // Harga pokok rata-rata tertimbang (average cost)
            const newStock = p.stock + i.qty;
            p.buyPrice = newStock > 0 ? ((Math.max(p.stock, 0) * p.buyPrice) + (i.qty * i.price)) / (Math.max(p.stock, 0) + i.qty) : i.price;
            p.stock = newStock;
            addMovement(p.id, 'in', i.qty, fd.date, no, 'Pembelian' + (fd.party ? ' dari ' + fd.party : ''));
          }
          return item;
        });

        const inv = { id, no, date: fd.date, party: fd.party.trim(), items: finalItems, subtotal: sub, discount, total, method: fd.method, note: fd.note };
        (isSale ? state.sales : state.purchases).push(inv);
        addTransaction({
          date: fd.date,
          type: isSale ? 'income' : 'expense',
          category: isSale ? CAT_SALE : CAT_PURCHASE,
          amount: total,
          note: (isSale ? 'Penjualan ' : 'Pembelian ') + no + (fd.party ? ' — ' + fd.party : ''),
          ref: id,
          method: fd.method,
        });
        save(); closeModal(); render();
        toast((isSale ? 'Penjualan ' : 'Pembelian ') + no + ' tersimpan');
        if (isSale) viewInvoice(kind, inv);
      };
    });
  }

  function viewInvoice(kind, inv) {
    const isSale = kind === 'sale';
    const s = state.settings;
    openModal((isSale ? 'Faktur ' : 'Pembelian ') + inv.no, `
      <div class="print-area">
        <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap">
          <div><strong style="font-size:18px">${esc(s.name)}</strong><br><span class="muted">${esc(s.address)}${s.phone ? '<br>' + esc(s.phone) : ''}</span></div>
          <div style="text-align:right"><strong>${isSale ? 'FAKTUR PENJUALAN' : 'BUKTI PEMBELIAN'}</strong><br>${esc(inv.no)}<br>${fmtDate(inv.date)}</div>
        </div>
        <p>${isSale ? 'Kepada' : 'Pemasok'}: <strong>${esc(inv.party) || 'Umum'}</strong></p>
        <div class="table-wrap"><table>
          <thead><tr><th>Barang</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead>
          <tbody>${inv.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="num">${rupiah(i.price)}</td><td class="num">${rupiah(i.qty * i.price)}</td></tr>`).join('')}</tbody>
        </table></div>
        <div class="totals">
          <div><span>Subtotal</span><span>${rupiah(inv.subtotal)}</span></div>
          ${inv.discount ? `<div><span>Diskon</span><span>− ${rupiah(inv.discount)}</span></div>` : ''}
          <div class="grand"><span>Total</span><span>${rupiah(inv.total)}</span></div>
          <div><span>Pembayaran</span><span>${esc(inv.method)}</span></div>
        </div>
        ${inv.note ? `<p class="muted">Catatan: ${esc(inv.note)}</p>` : ''}
        ${isSale ? '<p style="text-align:center" class="muted">Terima kasih atas pembelian Anda!</p>' : ''}
      </div>
      <div class="form-actions no-print"><button class="btn" data-close>Tutup</button><button class="btn btn-primary" id="printBtn">🖨 Cetak</button></div>`,
    (root) => { $('#printBtn', root).onclick = () => window.print(); });
  }

  function deleteInvoice(kind, inv) {
    const isSale = kind === 'sale';
    if (!isSale) {
      for (const i of inv.items) {
        const p = product(i.productId);
        if (p && p.stock < i.qty) return toast(`Tidak bisa dihapus: stok "${p.name}" sudah terpakai.`, 'error');
      }
    }
    if (!confirm(`Hapus ${inv.no}? Stok dan kas akan dikembalikan.`)) return;
    inv.items.forEach((i) => {
      const p = product(i.productId);
      if (p) p.stock += isSale ? i.qty : -i.qty;
    });
    state.movements = state.movements.filter((m) => m.ref !== inv.no);
    state.transactions = state.transactions.filter((t) => t.ref !== inv.id);
    if (isSale) state.sales = state.sales.filter((s) => s.id !== inv.id);
    else state.purchases = state.purchases.filter((s) => s.id !== inv.id);
    save(); render(); toast(inv.no + ' dihapus');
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
      if (b.dataset.del && confirm('Hapus transaksi ini?')) {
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
  // LAPORAN
  // =========================================================
  function renderReports(el) {
    const m = monthKey(today());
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

    const draw = () => {
      const from = $('#from').value, to = $('#to').value;
      const pl = profitLoss(from, to);
      const inRange = (d) => (!from || d >= from) && (!to || d <= to);

      // Barang terlaris
      const best = {};
      state.sales.filter((s) => inRange(s.date)).forEach((s) => s.items.forEach((i) => {
        const b = best[i.productId] || (best[i.productId] = { name: i.name, unit: i.unit, qty: 0, revenue: 0, profit: 0 });
        b.qty += i.qty; b.revenue += i.qty * i.price; b.profit += i.qty * (i.price - i.cost);
      }));
      const bestList = Object.values(best).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

      const row = (label, val, cls = '') => `<div class="report-row ${cls}"><span>${label}</span><span>${rupiah(val)}</span></div>`;

      $('#reports').innerHTML = `
        <div class="card">
          <div class="toolbar"><h3 style="margin:0">Laporan Laba Rugi</h3><span class="spacer"></span><button class="btn btn-sm" id="plCsv">⬇ CSV</button></div>
          ${row('Pendapatan Penjualan', pl.revenue)}
          ${row('Harga Pokok Penjualan (HPP)', -pl.cogs, 'indent')}
          ${row('<strong>Laba Kotor</strong>', pl.gross, 'total')}
          ${Object.entries(pl.otherIncome).map(([k, v]) => row(esc(k), v, 'indent')).join('')}
          ${row('Total Pendapatan Lain', pl.totalOther)}
          ${Object.entries(pl.expenses).map(([k, v]) => row(esc(k), -v, 'indent')).join('')}
          ${row('Total Beban Operasional', -pl.totalExp)}
          ${row('<strong>LABA BERSIH</strong>', pl.net, 'total')}
          <p class="muted" style="font-size:12px">Pembelian barang dicatat sebagai persediaan (HPP dihitung saat barang terjual). Modal masuk & prive tidak termasuk laba rugi.</p>
        </div>

        <div class="card">
          <h3>Ringkasan Arus Kas</h3>
          ${row('Total Kas Masuk', pl.cashIn)}
          ${row('Total Kas Keluar', -pl.cashOut)}
          ${row('<strong>Arus Kas Bersih</strong>', pl.cashIn - pl.cashOut, 'total')}
          <h3 class="mt">Posisi Saat Ini</h3>
          ${row('Saldo Kas', balance())}
          ${row('Nilai Persediaan Barang', inventoryValue())}
          ${row('<strong>Total Aset Lancar</strong>', balance() + inventoryValue(), 'total')}
        </div>

        <div class="card" style="grid-column:1/-1">
          <h3>Barang Terlaris</h3>
          <div class="table-wrap"><table>
            <thead><tr><th>#</th><th>Barang</th><th class="num">Terjual</th><th class="num">Pendapatan</th><th class="num">Laba Kotor</th></tr></thead>
            <tbody>${bestList.length ? bestList.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.name)}</td><td class="num">${fmtNum(b.qty)} ${esc(b.unit)}</td><td class="num">${rupiah(b.revenue)}</td><td class="num">${rupiah(b.profit)}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">Belum ada penjualan pada periode ini.</td></tr>'}</tbody>
          </table></div>
        </div>`;

      $('#plCsv').onclick = () => {
        const rows = [['Laporan Laba Rugi', (from || 'awal') + ' s/d ' + (to || 'sekarang')], ['Pendapatan Penjualan', pl.revenue], ['HPP', -pl.cogs], ['Laba Kotor', pl.gross]];
        Object.entries(pl.otherIncome).forEach(([k, v]) => rows.push([k, v]));
        Object.entries(pl.expenses).forEach(([k, v]) => rows.push([k, -v]));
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
  function renderSettings(el) {
    const s = state.settings;
    el.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <h3>Profil Bisnis</h3>
          <form id="profile" class="form-grid">
            <div class="full"><label>Nama Bisnis</label><input name="name" value="${esc(s.name)}" required></div>
            <div class="full"><label>Alamat</label><input name="address" value="${esc(s.address)}"></div>
            <div class="full"><label>Telepon</label><input name="phone" value="${esc(s.phone)}"></div>
            <div class="full form-actions"><button class="btn btn-primary">Simpan Profil</button></div>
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
        </div>
      </div>`;

    $('#profile').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      Object.assign(s, { name: fd.name.trim(), address: fd.address.trim(), phone: fd.phone.trim() });
      save(); render(); toast('Profil disimpan');
    };
    $('#cats').onsubmit = (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const parse = (v, must) => [...new Set([must, ...v.split('\n').map((x) => x.trim()).filter(Boolean)])];
      s.incomeCategories = parse(fd.inc, CAT_SALE);
      s.expenseCategories = parse(fd.exp, CAT_PURCHASE);
      save(); render(); toast('Kategori disimpan');
    };
    $('#backup').onclick = () => downloadFile('backup-bisnis-' + today() + '.json', JSON.stringify(state, null, 2), 'application/json');
    $('#restore').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (!Array.isArray(data.products) || !Array.isArray(data.transactions)) throw new Error('format');
          if (!confirm('Data saat ini akan diganti dengan isi backup. Lanjutkan?')) return;
          state = Object.assign(structuredClone(DEFAULT_STATE), data);
          save(); render(); toast('Data berhasil dipulihkan');
        } catch (err) { toast('File backup tidak valid.', 'error'); }
      };
      reader.readAsText(file);
    };
    $('#reset').onclick = () => {
      if (!confirm('Semua data akan dihapus permanen. Yakin?')) return;
      state = structuredClone(DEFAULT_STATE);
      save(); render(); toast('Semua data dihapus');
    };
    $('#demo').onclick = () => {
      if ((state.products.length || state.transactions.length) && !confirm('Data contoh akan menggantikan data saat ini. Lanjutkan?')) return;
      seedDemo(); render(); toast('Data contoh ditambahkan');
    };
  }

  function seedDemo() {
    state = structuredClone(DEFAULT_STATE);
    state.settings.name = 'Toko Sumber Rejeki';
    state.settings.address = 'Jl. Merdeka No. 10, Bandung';
    state.settings.phone = '0812-3456-7890';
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

    const d = new Date();
    const dateAt = (monthsAgo, day) => {
      const x = new Date(d.getFullYear(), d.getMonth() - monthsAgo, Math.min(day, 28));
      if (x > d) x.setTime(d.getTime());
      return x.getFullYear() + '-' + pad(x.getMonth() + 1, 2) + '-' + pad(x.getDate(), 2);
    };

    addTransaction({ date: dateAt(5, 1), type: 'income', category: 'Modal Masuk', amount: 25000000, note: 'Modal awal usaha' });

    const buy = (date, party, lines) => {
      state.counters.purchase++;
      const no = 'PO-' + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.purchase);
      const its = lines.map(([idx, qty]) => {
        const p = state.products[idx];
        const price = p.buyPrice;
        p.stock += qty;
        addMovement(p.id, 'in', qty, date, no, 'Pembelian dari ' + party);
        return { productId: p.id, name: p.name, unit: p.unit, qty, price };
      });
      const total = its.reduce((a, i) => a + i.qty * i.price, 0);
      const id = uid();
      state.purchases.push({ id, no, date, party, items: its, subtotal: total, discount: 0, total, method: 'Transfer', note: '' });
      addTransaction({ date, type: 'expense', category: CAT_PURCHASE, amount: total, note: 'Pembelian ' + no + ' — ' + party, ref: id });
    };
    const sell = (date, party, lines) => {
      state.counters.sale++;
      const no = 'INV-' + date.slice(0, 7).replace('-', '') + '-' + pad(state.counters.sale);
      const its = lines.filter(([idx, qty]) => state.products[idx].stock >= qty).map(([idx, qty]) => {
        const p = state.products[idx];
        p.stock -= qty;
        addMovement(p.id, 'out', qty, date, no, 'Penjualan' + (party ? ' ke ' + party : ''));
        return { productId: p.id, name: p.name, unit: p.unit, qty, price: p.sellPrice, cost: p.buyPrice };
      });
      if (!its.length) { state.counters.sale--; return; }
      const total = its.reduce((a, i) => a + i.qty * i.price, 0);
      const id = uid();
      state.sales.push({ id, no, date, party, items: its, subtotal: total, discount: 0, total, method: 'Tunai', note: '' });
      addTransaction({ date, type: 'income', category: CAT_SALE, amount: total, note: 'Penjualan ' + no + (party ? ' — ' + party : ''), ref: id });
    };

    // generator acak sederhana yang deterministik
    let seed = 7;
    const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
    const target = [60, 70, 80, 50, 50, 900, 60, 12];
    const customers = ['', '', 'Bu Siti', 'Pak Budi', 'Warung Maju', 'Bu Ani', 'Warung Berkah'];
    for (let mo = 5; mo >= 0; mo--) {
      const restock = target.map((t, idx) => [idx, t - state.products[idx].stock]).filter(([, q]) => q > 0);
      if (restock.length) buy(dateAt(mo, 1), 'CV Grosir Jaya', restock);
      for (let day = 2; day <= 28; day++) {
        if (mo === 0 && day > d.getDate()) break;
        const a = rnd(5), b = 5 + rnd(3) === 5 ? 6 : 7;
        sell(dateAt(mo, day), customers[rnd(customers.length)], [[a, 2 + rnd(4)], [(a + 2) % 5, 2 + rnd(3)], [5, 15 + rnd(20)], [b, 1 + rnd(3)]]);
      }
      addTransaction({ date: dateAt(mo, 5), type: 'expense', category: 'Sewa', amount: 1000000, note: 'Sewa ruko' });
      addTransaction({ date: dateAt(mo, 8), type: 'expense', category: 'Listrik & Air', amount: 275000, note: 'Tagihan listrik & air' });
      if (mo > 0 || d.getDate() >= 25) addTransaction({ date: dateAt(mo, 25), type: 'expense', category: 'Gaji Karyawan', amount: 1500000, note: 'Gaji 1 karyawan' });
      if (mo % 2 === 0) addTransaction({ date: dateAt(mo, 15), type: 'expense', category: 'Transportasi', amount: 150000, note: 'Ongkos kirim barang' });
    }
    save();
  }

  // ---------- Global events ----------
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  window.addEventListener('hashchange', render);
  $('#todayLabel').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  render();
})();
