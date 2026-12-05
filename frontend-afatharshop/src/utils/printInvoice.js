/**
 * Utility: openInvoicePrintTab
 * Opens the official Afatharshop Pre-Order invoice directly in a clean browser tab.
 * - Logo Afatharshop resmi dari index dengan background transparan (/logo-nobg.png)
 * - Varian & spesifikasi produk ditampilkan dengan sangat jelas (Varian, Warna, Ukuran)
 * - Rincian tagihan: ditagihkan kepada siapa, rekening tujuan, dan skema termin
 * - Riwayat pembayaran tersinkron: tanggal, rekening, keterangan, jumlah transfer
 * - Background putih bersih tanpa kontainer abu-abu
 * - Format penulisan Rupiah rapi (tabular-nums, right-aligned)
 */

import { DEFAULT_DP_PCT, defaultStagePcts, stageRowsOf } from './terminScheme';

export function buildInvoiceHTML(order, bankAccounts = [], options = {}) {
  if (!order) return '';

  const { insideModal = false } = options;
  const clean = (v) => String(v == null ? '' : v).trim();
  const esc = (v) =>
    clean(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const withoutSuffix = (s) => clean(s).replace(/\s*\(.*\)\s*$/, '');
  const formatOrderDate = (raw) => {
    const val = clean(raw);
    if (!val || val === '-' || val === '—') return '';
    if (/^\d{2}-\d{2}-\d{4}$/.test(val)) {
      return val;
    }
    // If ISO datetime with time component (contains 'T' or ':')
    if (val.includes('T') || (val.includes(':') && /\d{4}/.test(val))) {
      const parsed = new Date(val);
      if (!Number.isNaN(parsed.getTime())) {
        try {
          const parts = new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
          }).formatToParts(parsed);
          const d = parts.find((p) => p.type === 'day')?.value || '';
          const m = parts.find((p) => p.type === 'month')?.value || '';
          const y = parts.find((p) => p.type === 'year')?.value || '';
          if (d && m && y) return `${d}-${m}-${y}`;
        } catch {
          const d = String(parsed.getDate()).padStart(2, '0');
          const m = String(parsed.getMonth() + 1).padStart(2, '0');
          const y = parsed.getFullYear();
          return `${d}-${m}-${y}`;
        }
      }
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
      const [y, m, d] = val.slice(0, 10).split('-');
      return `${d}-${m}-${y}`;
    }
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      const d = String(parsed.getDate()).padStart(2, '0');
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const y = parsed.getFullYear();
      return `${d}-${m}-${y}`;
    }
    return val;
  };

  const formatRupiah = (val) => {
    const numVal = Number(val);
    const safe = Number.isFinite(numVal) ? Math.round(numVal) : 0;
    if (safe < 0) return `-Rp ${Math.abs(safe).toLocaleString('id-ID')}`;
    return `Rp ${safe.toLocaleString('id-ID')}`;
  };

  const orderNo = clean(order.orderNo) || clean(order.invoice) || '-';
  const officialInvoiceNo = clean(order.invoiceNumber) || '';
  const orderDate = formatOrderDate(order.date || order.checkoutDate || order.settledAt || order.created_at);

  const addressObj = order.address && typeof order.address === 'object' ? order.address : null;
  const recipientName =
    clean(order.recipientName) ||
    withoutSuffix(order.mitraName) ||
    clean(addressObj && addressObj.recipient) ||
    'Mitra Afatharshop';
  const recipientPhone =
    clean(order.recipientPhone) || clean(order.phone) || clean(addressObj && addressObj.phone);
  const recipientAddress =
    clean(order.recipientAddress) ||
    (typeof order.address === 'string' ? clean(order.address) : '') ||
    (addressObj
      ? [
          addressObj.street,
          addressObj.kelurahan,
          addressObj.kecamatan,
          addressObj.city,
          addressObj.province,
          addressObj.postalCode,
          addressObj.note
        ]
          .map(clean)
          .filter(Boolean)
          .join(', ')
      : '') ||
    'Alamat pengiriman belum diisi';

  // Helper untuk membersihkan dan memperjelas varian, warna, dan ukuran
  const parseSpecs = (it) => {
    const title = clean(it.title) || clean(it.produk) || 'Produk Pre-Order';
    let rawVariant = clean(it.variant) || clean(it.variation) || '';
    let color = clean(it.color) || clean(it.warna) || clean(it.selectedColor) || '';
    let size = clean(it.size) || clean(it.ukuran) || clean(it.selectedSize) || '';

    // Handle format "SCARF MOM ALL : IVORY"
    if (rawVariant.includes(' : ')) {
      const parts = rawVariant.split(' : ');
      if (parts[1] && !color) color = parts[1].trim();
      rawVariant = parts[0].trim();
    }

    // Normalisasi teks varian agar jelas dan tidak berulang dengan nama produk
    let variant = rawVariant;
    const lowerVar = rawVariant.toLowerCase();
    const lowerTitle = title.toLowerCase();

    if (lowerVar === 'hera bag all' || lowerVar === 'all' || lowerVar === 'all varian') {
      variant = 'All Size';
    } else if (lowerVar.startsWith(lowerTitle) && lowerVar.length > lowerTitle.length) {
      variant = rawVariant.slice(lowerTitle.length).replace(/^[\s-:–]+/, '').trim() || 'All Size';
    } else if (!variant) {
      variant = 'All Size';
    }

    return { title, variant, color, size };
  };

  const rawItems =
    (Array.isArray(order.items) && order.items.length && order.items) ||
    (Array.isArray(order._projectMeta?.items) && order._projectMeta.items.length && order._projectMeta.items) ||
    null;

  // Satu perhitungan untuk pesanan admin (harga ecer + diskon %) maupun toko
  // (harga sudah dipotong fee mitra). Diskon selalu diturunkan dari selisih
  // harga ecer dan harga mitra agar kolom invoice tidak pernah kosong/berbeda.
  const orderFeeTotal = Number(order.feeMitraNominal) || Number(order.discountNominal) || 0;
  const orderDiscountPct = Number(order.discountPct) || 0;
  const orderSubtotal = Number(order.subtotal) || 0;

  const normalizeItem = (it, index = 0) => {
    const qty = Math.max(1, Number(it.qty) || 1);
    const basePrice = Number(it.basePrice) || Number(it.retailPrice) || Number(it.hargaEcer) || 0;
    const storedPrice = Number(it.price) || 0;
    const storedPct =
      Number(it.discountPct) || (!rawItems || rawItems.length === 1 ? orderDiscountPct : 0);
    const feeTotal = Number(it.feeMitraNominal) || Number(it.discountNominal) || 0;
    let feePerUnit = Number(it.feeNominal) || (feeTotal > 0 ? feeTotal / qty : 0);
    if (!feePerUnit && orderFeeTotal > 0) {
      const share =
        rawItems && rawItems.length > 1 && orderSubtotal > 0
          ? orderFeeTotal * ((storedPrice * qty) / orderSubtotal)
          : orderFeeTotal;
      feePerUnit = share / qty;
    }
    const addonTotal = Number(it.addonTotal) || Number(it.addonNominal) || 0;
    const addon = Number(it.addon) || (addonTotal > 0 ? addonTotal / qty : 0);

    // Pesanan admin menyimpan harga ecer di `price`, pesanan toko menyimpan
    // harga bersih di `price` + harga ecer di `basePrice`.
    const hasBasePrice = basePrice > 0;
    const retailPrice = hasBasePrice ? basePrice : storedPrice;

    let netMitraPrice;
    if (storedPct > 0 && storedPct < 100) {
      netMitraPrice = Math.round(retailPrice * (1 - storedPct / 100));
    } else if (feePerUnit > 0) {
      netMitraPrice = retailPrice - feePerUnit;
    } else if (hasBasePrice && storedPrice > 0 && storedPrice < retailPrice) {
      netMitraPrice = storedPrice;
    } else {
      netMitraPrice = retailPrice;
    }
    netMitraPrice = Math.max(0, Math.round(netMitraPrice));

    const discountNominal = Math.max(0, retailPrice - netMitraPrice);
    const discountPct = storedPct > 0 ? storedPct : retailPrice > 0 ? Math.round((discountNominal / retailPrice) * 1000) / 10 : 0;
    const addonUnit = Math.max(0, Math.round(addon));
    const specs = parseSpecs(it);

    return {
      id: it.id ?? index + 1,
      title: specs.title,
      variant: specs.variant,
      color: specs.color,
      size: specs.size,
      retailPrice,
      discountNominal,
      discountPct,
      netMitraPrice,
      qty,
      addon: addonUnit,
      subtotal: (netMitraPrice + addonUnit) * qty
    };
  };

  const items = rawItems
    ? rawItems.map((it, index) => normalizeItem(it, index))
    : [normalizeItem({ ...order, title: order.title || order.produk })];


  const totalQty = items.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  const totalRetail = items.reduce((sum, item) => sum + Number(item.retailPrice) * Number(item.qty), 0);
  const totalDiscount = items.reduce((sum, item) => sum + Number(item.discountNominal) * Number(item.qty), 0);
  const totalPrice = items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);
  const totalAddon = items.reduce((sum, item) => sum + Number(item.addon) * Number(item.qty), 0);
  const ongkir = Number(order.ongkir) || 0;
  const totalDue = totalPrice + ongkir;

  const rawStatus = clean(order.status || order.paymentStatus || '');
  const cleanStatus = rawStatus.toLowerCase();
  const detailedStages =
    (Array.isArray(order.stageDetails) && order.stageDetails.length && order.stageDetails) ||
    (Array.isArray(order._projectMeta?.paymentStagesDetailed) && order._projectMeta.paymentStagesDetailed.length && order._projectMeta.paymentStagesDetailed) ||
    (Array.isArray(order.paymentStages) && order.paymentStages.length && order.paymentStages) ||
    [];

  const dpVerified = order.dpStatus === 'ACC' || cleanStatus.includes('dp terbayar');
  const dp2Verified =
    order.dp2Status === 'ACC' ||
    String(order.dp2Status || '').toLowerCase() === 'lunas' ||
    detailedStages.some(
      (stg, idx) =>
        (String(stg.type || '').toLowerCase().startsWith('cicilan') || (idx > 0 && idx < detailedStages.length - 1)) &&
        ['acc', 'lunas'].includes(String(stg.status || '').toLowerCase())
    );
  const pelunasanVerified = order.pelunasanStatus === 'ACC';
  const ongkirVerified = order.ongkirStatus === 'ACC';
  const statusLunas =
    cleanStatus === 'selesai' || cleanStatus === 'lunas' || cleanStatus === 'paid' || cleanStatus.startsWith('lunas');

  const dpNominal = Number(order.dpNominal) || 0;
  const dp2Nominal =
    Number(order.dp2Nominal) ||
    detailedStages.reduce((sum, stg, idx) => {
      const isMiddle =
        String(stg.type || '').toLowerCase().startsWith('cicilan') ||
        (stg.type !== 'dp' && stg.type !== 'pelunasan' && idx > 0 && idx < detailedStages.length - 1);
      return isMiddle ? sum + (Number(stg.amount) || 0) : sum;
    }, 0);
  const pelunasanDue =
    Number(order.pelunasanNominal) ||
    Math.max(0, (totalPrice || orderSubtotal) - dpNominal - dp2Nominal);
  const dpPaid = dpVerified ? dpNominal : 0;
  const dp2Paid = dp2Verified ? dp2Nominal : 0;
  const pelunasanPaid = pelunasanVerified ? pelunasanDue : 0;
  const ongkirPaid = ongkirVerified ? ongkir : 0;
  const paidAmount = statusLunas
    ? totalDue
    : Number(order.paidAmount) || dpPaid + dp2Paid + pelunasanPaid + ongkirPaid;
  const isPaid = statusLunas || (totalDue > 0 && paidAmount >= totalDue - 1);
  const isWaitingVerification =
    !isPaid &&
    (String(order.dpStatus || '').toLowerCase().includes('menunggu') ||
      String(order.dp2Status || '').toLowerCase().includes('menunggu') ||
      String(order.pelunasanStatus || '').toLowerCase().includes('menunggu') ||
      String(order.ongkirStatus || '').toLowerCase().includes('menunggu') ||
      detailedStages.some((stg) => String(stg.status || '').toLowerCase().includes('menunggu')) ||
      cleanStatus.includes('menunggu') ||
      cleanStatus.includes('verifikasi'));

  const statusText = isPaid
    ? 'LUNAS'
    : isWaitingVerification
    ? 'MENUNGGU VERIFIKASI'
    : paidAmount > 0
    ? dpPaid > 0 && dp2Paid > 0 && !pelunasanPaid && !ongkirPaid
      ? 'DP 1 & DP 2 TERVERIFIKASI'
      : dpPaid > 0 && !pelunasanPaid && !ongkirPaid
      ? 'DP TERVERIFIKASI'
      : 'DIBAYAR SEBAGIAN'
    : 'BELUM BAYAR';
  const statusClass = isPaid
    ? 'status-paid'
    : isWaitingVerification
    ? 'status-waiting'
    : paidAmount > 0
    ? 'status-partial'
    : 'status-unpaid';

  /* ---------------- Rincian tagihan & riwayat transfer (tersinkron) -------- */
  const activeBanks = (Array.isArray(bankAccounts) ? bankAccounts : []).filter(
    (b) => b && b.active !== false && clean(b.bank) && clean(b.accountNo)
  );
  const defaultBank = activeBanks[0] || null;

  const mitraName = withoutSuffix(order.mitraName) || recipientName;
  const mitraLevel = clean(order.level) || clean(order.mitraLevel);
  const mitraPhone = clean(order.mitraPhone) || clean(order.phone) || recipientPhone;
  const mitraCity = clean(order.city) || clean(addressObj && addressObj.city);
  const mitraEmail = clean(order.email) || clean(order.mitraEmail);

  const dpPctInvoice =
    Number(order.dpPct) ||
    ((totalPrice || totalDue) > 0 && dpNominal > 0
      ? Math.round((dpNominal / (totalPrice || totalDue)) * 100)
      : 0);

  const normalizeStageLabel = (label, index, total) => {
    const raw = String(label || '').trim();
    if (!raw) {
      if (total <= 2) return index === 0 ? 'DP' : 'Pelunasan';
      return index === 0 ? 'DP 1' : index === total - 1 ? 'Pelunasan' : `DP ${index + 1}`;
    }
    if (/^cicilan/i.test(raw)) {
      if (total <= 2) return 'Pelunasan';
      const numMatch = raw.match(/\d+/);
      const num = numMatch ? Number(numMatch[0]) + 1 : index + 1;
      return `DP ${num}`;
    }
    if (/^termin\s*\d*\s*[·-]\s*cicilan/i.test(raw)) {
      if (total <= 2) return 'Pelunasan';
      return `DP ${index + 1}`;
    }
    return raw;
  };

  const schemeStages = (() => {
    const baseAmount = totalPrice || orderSubtotal;
    if (Array.isArray(detailedStages) && detailedStages.length >= 2) {
      const usableDetailed = detailedStages.filter((s) => Number(s?.pct ?? s?.percent) > 0 || Number(s?.amount) > 0);
      if (usableDetailed.length >= 2) {
        return usableDetailed.map((s, i, arr) => {
          const pct = Number(s.pct ?? s.percent) || (baseAmount > 0 && Number(s.amount) > 0 ? Math.round((Number(s.amount) / baseAmount) * 100) : 0);
          return {
            label: normalizeStageLabel(s.label || s.stage || s.type, i, arr.length),
            pct,
            amount: Number(s.amount) || (baseAmount > 0 ? Math.round((baseAmount * pct) / 100) : 0),
            date: clean(s.date || s.due_at)
          };
        });
      }
    }
    const rows = stageRowsOf(order);
    if (rows) {
      return rows.map((s, i, arr) => ({
        label: normalizeStageLabel(s.label, i, arr.length),
        pct: Number(s.pct) || 0,
        amount: Number(s.amount) || (baseAmount > 0 ? Math.round((baseAmount * (Number(s.pct) || 0)) / 100) : 0),
        date: clean(s.date)
      }));
    }
    const pcts = defaultStagePcts(order.terminCount || (order.hasDp2 || dp2Nominal > 0 ? 3 : 2), dpPctInvoice || DEFAULT_DP_PCT);
    return pcts.map((pct, index, arr) => ({
      label: normalizeStageLabel('', index, arr.length),
      pct,
      amount: baseAmount > 0 ? Math.round((baseAmount * pct) / 100) : 0,
      date: index === arr.length - 1 ? clean(order.pelunasanDueDate) : ''
    }));
  })();

  const isWaitingStatus = (value) => String(value || '').toLowerCase().includes('menunggu');
  const isDepositStr = (val) => String(val || '').toLowerCase().includes('deposit');

  const isDepositStage = (bankField, noteField, isDepFlag, paymentObj) => {
    if (isDepFlag) return true;
    if (paymentObj) {
      const proof = String(paymentObj.proof_url || '').toUpperCase();
      const method = String(paymentObj.method || '').toLowerCase();
      const bName = String(paymentObj.bank_name || paymentObj.bank || '').toLowerCase();
      if (proof === 'DEPOSIT' || method === 'deposit' || bName.includes('deposit')) return true;
    }
    return isDepositStr(order[bankField]) || isDepositStr(order[noteField]);
  };

  const bankForStage = (bankField, accountField, noteField, isDepFlag, paymentObj) => {
    if (isDepositStage(bankField, noteField, isDepFlag, paymentObj)) {
      return {
        bank: 'Deposit',
        account: 'Saldo Deposit',
        isDeposit: true
      };
    }
    return {
      bank: clean(order[bankField]) || (defaultBank ? clean(defaultBank.bank) : ''),
      account: clean(order[accountField]) || (defaultBank ? clean(defaultBank.accountNo) : ''),
      isDeposit: false
    };
  };

  const paymentRows = [];

  const allPayments = (Array.isArray(order.payments) && order.payments.length ? order.payments : null) ||
    (Array.isArray(order.invoice?.payments) && order.invoice.payments.length ? order.invoice.payments : null) ||
    [];

  const findPaymentForStage = (instId, typeHint) => {
    if (instId && allPayments.length) {
      const matched = allPayments.find((p) => Number(p.installment_id) === Number(instId));
      if (matched) return matched;
    }
    if (typeHint && allPayments.length) {
      const matched = allPayments.find((p) => String(p.type || p.stage || '').toLowerCase().includes(typeHint));
      if (matched) return matched;
    }
    return null;
  };

  // 1. DP / DP 1
  const dpPaymentObj = order.dpPayment || findPaymentForStage(order.dpInstallmentId, 'dp');
  const dpIsDep = isDepositStage('dpBank', 'dpNote', order.isDpDeposit, dpPaymentObj);
  const dpRowDate = clean(order.dpPaidAt) || clean(order.dpDate) || clean(dpPaymentObj?.verified_at) || clean(dpPaymentObj?.uploaded_at) || clean(order.dpVerifiedAt) || clean(order.dpSubmittedAt);
  const hasMultiDp = Boolean(order.hasDp2 || dp2Nominal > 0 || schemeStages.length > 2 || detailedStages.length > 2);
  const dpLabel = hasMultiDp ? 'DP 1' : 'DP';
  if (dpVerified || isWaitingStatus(order.dpStatus) || Boolean(order.dpProof) || (dpPaymentObj && Number(dpPaymentObj.amount) > 0) || dpRowDate) {
    const bank = dpIsDep
      ? { bank: 'Deposit', account: 'Saldo Deposit' }
      : bankForStage('dpBank', 'dpBankAccount', 'dpNote', dpIsDep, dpPaymentObj);
    paymentRows.push({
      date: dpRowDate,
      ...bank,
      label: `${dpLabel}${dpPctInvoice ? ` ${dpPctInvoice}%` : ''}`,
      amount: dpNominal,
      verified: dpVerified,
      waiting: isWaitingStatus(order.dpStatus) || Boolean(order.dpProof)
    });
  }

  // 2. Tahap DP 2 / cicilan lanjutan (sinkron antara projectOrder mitra & coreOrder admin)
  let pushedDp2Stage = false;
  if (Array.isArray(detailedStages) && detailedStages.length > 2) {
    detailedStages.forEach((stg, sIdx) => {
      const stgType = String(stg.type || '').toLowerCase();
      if (stgType === 'dp' || stgType === 'pelunasan' || (!stgType && (sIdx === 0 || sIdx === detailedStages.length - 1))) return;
      const stgPay = stg.payment || findPaymentForStage(stg.id || order.dp2InstallmentId, 'cicilan');
      const resolvedStatus = stg.status || order.dp2Status || '';
      const resolvedProof = stg.proof || stgPay?.image || stgPay?.proof_url || order.dp2Proof || '';
      const stgIsDep = isDepositStage('dp2Bank', 'dp2Note', order.isDp2Deposit, stgPay) || isDepositStr(stg.bank);
      const isAcc = String(resolvedStatus).toLowerCase() === 'acc' || String(resolvedStatus).toLowerCase() === 'lunas';
      const hasProof = Boolean(resolvedProof);
      const hasPayRecord = Boolean(stgPay && (Number(stgPay.nominal) > 0 || Number(stgPay.amount) > 0));
      const stgDate =
        clean(stgPay?.verified_at) ||
        clean(stgPay?.uploaded_at) ||
        clean(stgPay?.date) ||
        clean(order.dp2PaidAt) ||
        clean(order.dp2Date) ||
        clean(order.dp2VerifiedAt) ||
        clean(order.dp2SubmittedAt);

      if (!isAcc && !hasProof && !hasPayRecord && !isWaitingStatus(resolvedStatus) && !stgDate) {
        return;
      }

      const label = normalizeStageLabel(stg.label || `DP ${sIdx + 1}`, sIdx, detailedStages.length);
      const stgPct = Number(stg.pct) || Number(order.dp2Pct) || 0;
      const stgBank = stgIsDep
        ? { bank: 'Deposit', account: 'Saldo Deposit' }
        : {
            bank: clean(stgPay?.bank) || clean(stg.bank) || clean(order.dp2Bank) || (defaultBank ? clean(defaultBank.bank) : ''),
            account: clean(stgPay?.account) || clean(stg.account) || clean(order.dp2BankAccount) || (defaultBank ? clean(defaultBank.accountNo) : '')
          };

      pushedDp2Stage = true;
      paymentRows.push({
        date: stgDate || clean(order.date),
        ...stgBank,
        label: `${label}${stgPct && !label.includes('%') ? ` ${stgPct}%` : ''}`,
        amount: Number(stgPay?.nominal) || Number(stg.amount) || dp2Nominal || 0,
        verified: isAcc,
        waiting: !isAcc && (isWaitingStatus(resolvedStatus) || hasProof)
      });
    });
  }

  if (!pushedDp2Stage && (order.hasDp2 || dp2Nominal > 0)) {
    const dp2PaymentObj = order.dp2Payment || findPaymentForStage(order.dp2InstallmentId, 'cicilan');
    const dp2IsDep = isDepositStage('dp2Bank', 'dp2Note', order.isDp2Deposit, dp2PaymentObj);
    const dp2RowDate =
      clean(order.dp2PaidAt) ||
      clean(order.dp2Date) ||
      clean(dp2PaymentObj?.verified_at) ||
      clean(dp2PaymentObj?.uploaded_at) ||
      clean(order.dp2VerifiedAt) ||
      clean(order.dp2SubmittedAt);
    if (dp2Verified || isWaitingStatus(order.dp2Status) || Boolean(order.dp2Proof) || (dp2PaymentObj && Number(dp2PaymentObj.amount) > 0) || dp2RowDate) {
      const bank = dp2IsDep
        ? { bank: 'Deposit', account: 'Saldo Deposit' }
        : bankForStage('dp2Bank', 'dp2BankAccount', 'dp2Note', dp2IsDep, dp2PaymentObj);
      const dp2PctVal = Number(order.dp2Pct) || (schemeStages[1]?.pct ? Number(schemeStages[1].pct) : 0);
      paymentRows.push({
        date: dp2RowDate,
        ...bank,
        label: `DP 2${dp2PctVal ? ` ${dp2PctVal}%` : ''}`,
        amount: dp2Nominal || Number(dp2PaymentObj?.amount) || 0,
        verified: dp2Verified,
        waiting: !dp2Verified && (isWaitingStatus(order.dp2Status) || Boolean(order.dp2Proof))
      });
    }
  }

  // 3. Pelunasan
  const pelunasanPaymentObj = order.pelunasanPayment || findPaymentForStage(order.pelunasanInstallmentId, 'pelunasan');
  const pelunasanIsDep = isDepositStage('pelunasanBank', 'pelunasanNote', order.isPelunasanDeposit, pelunasanPaymentObj);
  const pelunasanAmount = Number(order.pelunasanSubmittedNominal) || pelunasanDue || 0;
  const pelunasanDate = clean(order.pelunasanPaidAt) || clean(order.pelunasanDate) || clean(pelunasanPaymentObj?.verified_at) || clean(pelunasanPaymentObj?.uploaded_at) || clean(order.pelunasanVerifiedAt) || clean(order.pelunasanSubmittedAt);
  if (pelunasanAmount > 0 && (pelunasanVerified || pelunasanDate || order.pelunasanProof)) {
    const bank = pelunasanIsDep
      ? { bank: 'Deposit', account: 'Saldo Deposit' }
      : bankForStage('pelunasanBank', 'pelunasanBankAccount', 'pelunasanNote', pelunasanIsDep, pelunasanPaymentObj);
    paymentRows.push({
      date: pelunasanDate,
      ...bank,
      label: 'Pelunasan',
      amount: pelunasanAmount,
      verified: pelunasanVerified,
      waiting: isWaitingStatus(order.pelunasanStatus) || Boolean(order.pelunasanProof)
    });
  }

  // 4. Ongkir
  const ongkirPaymentObj = order.ongkirPayment || allPayments.find((p) => !p.installment_id);
  const ongkirIsDep = isDepositStage('ongkirBank', 'ongkirNote', order.isOngkirDeposit, ongkirPaymentObj);
  const ongkirAmount = Number(order.ongkirSubmittedNominal) || ongkir || 0;
  const ongkirDate = clean(order.ongkirPaidAt) || clean(order.ongkirDate) || clean(ongkirPaymentObj?.verified_at) || clean(ongkirPaymentObj?.uploaded_at) || clean(order.ongkirVerifiedAt) || clean(order.ongkirSubmittedAt);
  if (ongkirAmount > 0 && (ongkirVerified || ongkirDate || order.ongkirProof)) {
    const bank = ongkirIsDep
      ? { bank: 'Deposit', account: 'Saldo Deposit' }
      : bankForStage('ongkirBank', 'ongkirBankAccount', 'ongkirNote', ongkirIsDep, ongkirPaymentObj);
    paymentRows.push({
      date: ongkirDate,
      ...bank,
      label: 'Ongkos Kirim',
      amount: ongkirAmount,
      verified: ongkirVerified,
      waiting: isWaitingStatus(order.ongkirStatus) || Boolean(order.ongkirProof)
    });
  }

  if (!paymentRows.length && paidAmount > 0) {
    const isDep = order.isDpDeposit || isDepositStr(order.bank) || isDepositStr(order.note);
    paymentRows.push({
      date: clean(order.date),
      bank: isDep ? 'Deposit' : (clean(order.bank) || (defaultBank ? clean(defaultBank.bank) : '')),
      account: isDep ? 'Saldo Deposit' : (clean(order.bankAccount) || (defaultBank ? clean(defaultBank.accountNo) : '')),
      label: 'Pembayaran diterima',
      amount: paidAmount,
      verified: true,
      waiting: false
    });
  }

  // Hanya baris pembayaran yang sudah diverifikasi (uang benar-benar diterima)
  // yang dihitung ke Total Transfer / Sudah Dibayar / Sisa Pembayaran, agar
  // angka invoice selalu konsisten dengan pembayaran yang diterima Finance.
  const totalTransfer = paymentRows.reduce(
    (sum, row) => sum + (row.verified ? (Number(row.amount) || 0) : 0),
    0
  );
  const receivedAmount = statusLunas ? totalDue : Math.min(totalDue, totalTransfer);
  const balanceDue = Math.max(0, totalDue - receivedAmount);

  // Rincian alamat & ongkir split (bila ada multi-alamat dalam 1 invoice)
  const splitShippingGroups = (() => {
    const map = new Map();
    (rawItems || []).forEach((it) => {
      (it.splits || []).forEach((sp) => {
        const key = String(sp.address?.id ?? sp.address?.recipient ?? sp.id ?? '');
        if (!key) return;
        if (!map.has(key)) {
          const addrObj = sp.address || {};
          const addrStr =
            clean(addrObj.address) ||
            [addrObj.street, addrObj.subdistrict, addrObj.district, addrObj.city, addrObj.province, addrObj.postalCode]
              .map(clean)
              .filter(Boolean)
              .join(', ');
          map.set(key, {
            key,
            recipient: clean(addrObj.recipient || addrObj.name) || recipientName,
            phone: clean(addrObj.phone) || recipientPhone,
            address: addrStr || '-',
            courier: clean(sp.courier?.name),
            ongkir: Number(sp.ongkir ?? sp.shipping_cost) || 0,
            qty: 0
          });
        }
        const g = map.get(key);
        g.qty += Math.max(0, Number(sp.qty) || 0);
        if (sp.courier?.name) g.courier = clean(sp.courier.name);
        const spCost = Number(sp.ongkir ?? sp.shipping_cost) || 0;
        if (spCost > 0) g.ongkir = spCost;
      });
    });
    return [...map.values()];
  })();

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : '';

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <base href="${origin}/" />
  <title>Invoice ${orderNo} - Afatharshop</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 15mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      background: #ffffff;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
    }

    /* Screen Toolbar (hidden in print) */
    .screen-toolbar {
      max-width: 780px;
      margin: 12px auto 16px auto;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 10px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
    }
    .toolbar-info {
      font-size: 11.5px;
      color: #374151;
    }
    .toolbar-info strong {
      color: #111827;
      font-family: monospace;
    }
    .toolbar-actions {
      display: flex;
      gap: 8px;
    }
    .btn-print {
      background: #6B1416;
      color: #ffffff;
      border: none;
      padding: 7px 16px;
      font-size: 12px;
      font-weight: 700;
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .btn-close {
      background: #f3f4f6;
      color: #374151;
      border: 1px solid #d1d5db;
      padding: 7px 12px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
    }

    /* Printable Invoice Container (Pure White) */
    .invoice-card {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      padding: 24px 32px;
    }

    /* Top Row: Title & Status Box */
    .top-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .invoice-title {
      font-size: 26px;
      font-weight: 800;
      color: #111827;
      letter-spacing: -0.5px;
      line-height: 1.1;
    }

    /* Status Badge */
    .status-box {
      display: inline-block;
      padding: 4px 18px;
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 1px;
      text-transform: uppercase;
      border-radius: 2px;
      background: transparent;
    }
    .status-unpaid {
      border: 1.5px solid #dc2626;
      color: #dc2626;
    }
    .status-paid {
      border: 1.5px solid #16a34a;
      color: #16a34a;
    }
    .status-waiting {
      border: 1.5px solid #d97706;
      color: #d97706;
    }
    .status-partial {
      border: 1.5px solid #2563eb;
      color: #2563eb;
    }

    /* Brand Logo matching index (Seamless Transparent Background) */
    .brand-logo-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-top: 6px;
    }
    .brand-logo-img {
      width: 44px;
      height: 44px;
      object-fit: contain;
      background: transparent;
    }
    .brand-text {
      display: flex;
      flex-direction: column;
    }
    .brand-name {
      font-size: 15px;
      font-weight: 800;
      color: #92400e;
      letter-spacing: 0.8px;
      line-height: 1.1;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .brand-sub {
      font-size: 8.5px;
      color: #b45309;
      font-weight: 700;
      letter-spacing: 2px;
      text-transform: uppercase;
      margin-top: 2px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    /* Diterbitkan Oleh */
    .publisher-section {
      margin-top: 14px;
    }
    .publisher-label {
      font-size: 9.5px;
      font-weight: 600;
      color: #4b5563;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .publisher-name {
      font-size: 11px;
      font-weight: 700;
      color: #111827;
      margin-top: 2px;
    }

    /* 2-Column Meta Table (Nomor Invoice & Tanggal Order) */
    table.two-col-meta {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #d1d5db;
      margin-top: 8px;
      background: transparent;
    }
    td.two-col-cell {
      width: 50%;
      padding: 7px 12px;
      text-align: center;
      border: 1px solid #d1d5db;
      background: transparent;
    }
    .cell-lbl {
      font-size: 9.5px;
      color: #6b7280;
      margin-bottom: 2px;
    }
    .cell-val {
      font-size: 11.5px;
      font-weight: 700;
      color: #111827;
    }
    .cell-val.mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    /* Tujuan Pengiriman */
    .shipping-section {
      margin-top: 10px;
    }
    .shipping-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #374151;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 3px;
    }
    .shipping-content {
      background: transparent;
      font-size: 10.5px;
      color: #1f2937;
      line-height: 1.4;
    }
    .shipping-recipient {
      font-size: 11px;
      color: #111827;
    }
    .shipping-address {
      font-size: 10px;
      color: #4b5563;
      margin-top: 2px;
    }

    /* Products Table */
    table.products-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      border: 1px solid #d1d5db;
      font-size: 10px;
      background: transparent;
    }
    table.products-table th {
      background: #ffffff;
      border: 1px solid #d1d5db;
      padding: 6px 7px;
      font-weight: 700;
      color: #374151;
      font-size: 9.5px;
    }
    table.products-table td {
      border: 1px solid #d1d5db;
      padding: 6px 7px;
      vertical-align: top;
      background: #ffffff;
    }
    table.products-table tr.total-row td {
      border-top: 1.5px solid #9ca3af;
      background: #f9fafb;
    }
    .product-title {
      font-weight: 700;
      font-size: 11px;
      color: #111827;
    }
    .product-specs {
      margin-top: 3px;
      font-size: 10px;
      color: #111827;
      line-height: 1.4;
    }
    .product-specs strong {
      color: #4b5563;
      font-size: 9.5px;
    }
    .spec-val {
      font-weight: 600;
      color: #111827;
    }

    .num-rp {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum";
    }

    /* Financial Summary (Right Aligned) */
    .summary-container {
      display: flex;
      justify-content: flex-end;
      margin-top: 8px;
    }
    .summary-table {
      width: 360px;
      font-size: 10.5px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 2.5px 0;
      color: #1f2937;
    }
    .summary-row.bold {
      font-weight: 700;
      color: #111827;
    }
    .summary-row .lbl {
      color: #374151;
    }
    .summary-row.bold .lbl {
      color: #111827;
    }

    /* Rincian Tagihan */
    .section-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #374151;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-bottom: 4px;
    }
    .billing-section,
    .payment-section {
      margin-top: 10px;
    }
    .billing-grid {
      display: flex;
      gap: 10px;
      align-items: stretch;
    }
    .billing-box {
      flex: 1 1 50%;
      border: 1px solid #d1d5db;
      padding: 7px 10px 8px;
      background: #ffffff;
    }
    .billing-head {
      font-size: 8.5px;
      font-weight: 700;
      color: #6b7280;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      margin-bottom: 4px;
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 3px;
    }
    .billing-row {
      display: flex;
      gap: 6px;
      font-size: 10px;
      line-height: 1.5;
    }
    .billing-key {
      flex: 0 0 52px;
      color: #6b7280;
    }
    .billing-val {
      flex: 1 1 auto;
      font-weight: 600;
      color: #111827;
      word-break: break-word;
    }
    .billing-val.mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-weight: 600;
    }
    .bank-line {
      font-size: 10px;
      line-height: 1.45;
      padding: 2px 0;
    }
    .bank-line + .bank-line {
      border-top: 1px dashed #e5e7eb;
      margin-top: 2px;
      padding-top: 3px;
    }
    .bank-line .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .bank-holder {
      font-size: 9px;
      color: #6b7280;
    }
    .bank-empty {
      font-size: 10px;
      color: #9ca3af;
    }
    .scheme-line {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 6px;
      font-size: 10px;
    }
    .scheme-line .billing-key {
      flex: 0 0 auto;
    }
    .scheme-chip {
      border: 1px solid #d1d5db;
      border-radius: 3px;
      padding: 1px 7px;
      font-size: 9.5px;
      font-weight: 600;
      color: #374151;
      background: #f9fafb;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    /* Riwayat Pembayaran */
    table.payment-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #d1d5db;
      font-size: 10px;
      background: #ffffff;
    }
    table.payment-table th {
      border: 1px solid #d1d5db;
      padding: 5px 7px;
      font-size: 9px;
      font-weight: 700;
      color: #374151;
      text-align: left;
      background: #f9fafb;
    }
    table.payment-table td {
      border: 1px solid #d1d5db;
      padding: 5px 7px;
      vertical-align: top;
    }
    table.payment-table tr.pay-total td {
      background: #f9fafb;
      font-weight: 700;
      border-top: 1.5px solid #9ca3af;
    }
    .pay-label {
      font-weight: 600;
      color: #111827;
    }
    .pay-state {
      display: inline-block;
      margin-left: 5px;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.3px;
      text-transform: uppercase;
    }
    .pay-state.ok { color: #16a34a; }
    .pay-state.wait { color: #d97706; }
    .pay-state.none { color: #9ca3af; }
    .pay-rek {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      color: #1f2937;
    }
    .pay-bank {
      font-weight: 600;
      color: #111827;
    }
    .pay-empty {
      font-size: 10px;
      color: #9ca3af;
      padding: 5px 2px 0;
    }

    /* Clean 1-Page Footer */
    .footer-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 14px;
      font-size: 9px;
      color: #9ca3af;
    }

    /* Print Overrides: Pure White 1-Page Output */
    @media print {
      html, body {
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .screen-toolbar {
        display: none !important;
      }
      .invoice-card {
        padding: 0 !important;
        margin: 0 !important;
        max-width: 100% !important;
      }
      .billing-box,
      .payment-section,
      .summary-container,
      table.products-table {
        page-break-inside: avoid;
      }
      tr {
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>

  <!-- Screen Toolbar (Only visible on browser screen) -->
  ${
    insideModal
      ? ''
      : `<div class="screen-toolbar no-print">
    <div class="toolbar-info">
      Pratinjau invoice <strong>${esc(orderNo)}</strong>
    </div>
    <div class="toolbar-actions">
      <button onclick="window.print()" class="btn-print">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 9 6 2 18 2 18 9"></polyline>
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
          <rect x="6" y="14" width="12" height="8"></rect>
        </svg>
        <span>Print</span>
      </button>
      <button onclick="window.close()" class="btn-close">
        Tutup
      </button>
    </div>
  </div>`
  }

  <!-- Printable Invoice Document -->
  <div class="invoice-card">

    <!-- Top Row: Title & Status Box -->
    <div class="top-row">
      <div>
        <div class="invoice-title">Invoice</div>
        
        <!-- Official Afatharshop Logo from Index (Transparent Background) -->
        <div class="brand-logo-wrap">
          <img src="/logo-nobg.png" alt="Afatharshop" class="brand-logo-img" />
          <div class="brand-text">
            <div class="brand-name">AFATHARSHOP</div>
            <div class="brand-sub">MOSLEM WOMENS NEEDS</div>
          </div>
        </div>
      </div>

      <div class="status-box ${statusClass}">
        ${statusText}
      </div>
    </div>

    <!-- Diterbitkan Oleh -->
    <div class="publisher-section">
      <div class="publisher-label">DITERBITKAN OLEH :</div>
      <div class="publisher-name">Afatharshop Official</div>
    </div>

    <!-- Nomor Invoice & Tanggal Order -->
    <table class="two-col-meta">
      <tr>
        <td class="two-col-cell">
          <div class="cell-lbl">Nomor Invoice</div>
          <div class="cell-val mono">${esc(officialInvoiceNo || orderNo)}${officialInvoiceNo && officialInvoiceNo !== orderNo ? ` <span style="font-size: 9px; font-weight: 500; color: #6b7280;">(${esc(orderNo)})</span>` : ''}</div>
        </td>
        <td class="two-col-cell">
          <div class="cell-lbl">Tanggal Order</div>
          <div class="cell-val">${orderDate}</div>
        </td>
      </tr>
    </table>

    <!-- RINCIAN TAGIHAN: ditagihkan kepada & rekening tujuan -->
    <div class="billing-section">
      <div class="section-label">Rincian Tagihan</div>
      <div class="billing-grid">
        <div class="billing-box">
          <div class="billing-head">Ditagihkan Kepada</div>
          <div class="billing-row"><span class="billing-key">Nama</span><span class="billing-val">${esc(mitraName)}</span></div>
          ${mitraLevel ? `<div class="billing-row"><span class="billing-key">Level</span><span class="billing-val">${esc(mitraLevel)}</span></div>` : ''}
          ${mitraPhone ? `<div class="billing-row"><span class="billing-key">WhatsApp</span><span class="billing-val mono">${esc(mitraPhone)}</span></div>` : ''}
          ${mitraCity ? `<div class="billing-row"><span class="billing-key">Kota</span><span class="billing-val">${esc(mitraCity)}</span></div>` : ''}
          ${mitraEmail ? `<div class="billing-row"><span class="billing-key">Email</span><span class="billing-val">${esc(mitraEmail)}</span></div>` : ''}
        </div>
        <div class="billing-box">
          <div class="billing-head">Rekening Tujuan Transfer</div>
          ${
            activeBanks.length
              ? activeBanks
                  .map(
                    (b) => `<div class="bank-line">
            <span class="pay-bank">${esc(b.bank)}</span> <span class="mono">${esc(b.accountNo)}</span>
            <div class="bank-holder">a.n. ${esc(b.holder)}</div>
          </div>`
                  )
                  .join('')
              : '<div class="bank-empty">Rekening belum diatur oleh admin.</div>'
          }
        </div>
      </div>
      <div class="scheme-line">
        <span class="billing-key">Skema Pembayaran</span>
        ${schemeStages
          .map(
            (s) =>
              `<span class="scheme-chip">${esc(s.label)} · ${s.pct}%${
                s.amount > 0 ? ` (${formatRupiah(s.amount)})` : ''
              }${s.date ? ` · ${formatOrderDate(s.date)}` : ''}</span>`
          )
          .join('')}
        <span class="scheme-chip">Total Tagihan · ${formatRupiah(totalDue)}</span>
      </div>
    </div>

    <!-- TUJUAN PENGIRIMAN -->
    <div class="shipping-section">
      <div class="shipping-label">TUJUAN PENGIRIMAN</div>
      <div class="shipping-content">
        ${
          splitShippingGroups.length > 0
            ? splitShippingGroups
                .map(
                  (g, idx) => `<div style="${idx > 0 ? 'margin-top: 5px; padding-top: 5px; border-top: 1px dashed #e5e7eb;' : ''}">
          <div class="shipping-recipient">
            <strong>Alamat #${idx + 1}: ${esc(g.recipient)}</strong> ${g.phone ? `<span style="font-family: monospace;">(${esc(g.phone)})</span>` : ''}${g.courier ? ` &middot; <span style="font-size: 9px; color: #374151;">${esc(g.courier)}</span>` : ''}${g.ongkir > 0 ? ` &middot; <strong style="color: #065f46;">Ongkir ${formatRupiah(g.ongkir)}</strong>` : ''}
          </div>
          <div class="shipping-address">${esc(g.address)} (${g.qty} pcs)</div>
        </div>`
                )
                .join('')
            : `<div class="shipping-recipient">
          <strong>${esc(recipientName)}</strong> ${recipientPhone ? `<span style="font-family: monospace;">(${esc(recipientPhone)})</span>` : ''}
        </div>
        <div class="shipping-address">${esc(recipientAddress)}</div>`
        }
      </div>
    </div>

    <!-- Products Table -->
    <table class="products-table">
      <thead>
        <tr>
          <th style="width: 25px; text-align: center;">No</th>
          <th style="text-align: left;">Nama Produk</th>
          <th style="width: 35px; text-align: center;">Qty</th>
          <th style="width: 85px; text-align: right;">Harga Ecer</th>
          ${totalDiscount > 0 ? '<th style="width: 85px; text-align: right;">Diskon Mitra</th>' : ''}
          <th style="width: 85px; text-align: right;">Harga Mitra</th>
          ${totalAddon > 0 ? '<th style="width: 85px; text-align: right;">Tambahan Harga</th>' : ''}
          <th style="width: 90px; text-align: right;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${items
          .map((item, index) => {
            const disc = Number(item.discountPct) || 0;
            const discNominal = Number(item.discountNominal) || 0;
            const netPrice = Number(item.netMitraPrice) || 0;
            const addon = Number(item.addon) || 0;
            const qtyItem = Number(item.qty) || 1;
            const itemSubtotal = Number(item.subtotal) || 0;
            const discLabel =
              discNominal > 0 ? `<span style="color: #b91c1c;">-${formatRupiah(discNominal)}</span>` : '<span style="color: #9ca3af;">&mdash;</span>';

            return `
          <tr>
            <td style="text-align: center;">${index + 1}</td>
            <td>
              <div class="product-title">${esc(item.title)}</div>
              <div class="product-specs">
                <strong>Varian:</strong> <span class="spec-val">${esc(item.variant)}</span>
                ${
                  item.color
                    ? `&nbsp;&bull;&nbsp;<strong>Warna:</strong> <span class="spec-val">${esc(item.color)}</span>`
                    : ''
                }
                ${
                  item.size
                    ? `&nbsp;&bull;&nbsp;<strong>Ukuran:</strong> <span class="spec-val">${esc(item.size)}</span>`
                    : ''
                }
              </div>
            </td>
            <td style="text-align: center; font-weight: 700;">${qtyItem}</td>
            <td class="num-rp">${formatRupiah(item.retailPrice)}</td>
            ${
              totalDiscount > 0
                ? '<td class="num-rp" style="color: #b91c1c;">' +
                  discLabel +
                  (disc > 0
                    ? '<div style="font-size: 8.5px; color: #9ca3af; text-align: right;">' + disc + '%</div>'
                    : '') +
                  '</td>'
                : ''
            }
            <td class="num-rp">${formatRupiah(netPrice)}</td>
            ${totalAddon > 0 ? '<td class="num-rp">' + (addon > 0 ? formatRupiah(addon * qtyItem) : '<span style="color: #9ca3af;">&mdash;</span>') + '</td>' : ''}
            <td class="num-rp" style="font-weight: 700; color: #111827;">${formatRupiah(itemSubtotal)}</td>
          </tr>
        `;
          })
          .join('')}
        <tr class="total-row">
          <td colspan="2" style="text-align: center; font-weight: 700; letter-spacing: 0.8px;">TOTAL</td>
          <td style="text-align: center; font-weight: 700;">${totalQty}</td>
          <td class="num-rp" style="font-weight: 700;">${formatRupiah(totalRetail)}</td>
          ${totalDiscount > 0 ? '<td class="num-rp" style="font-weight: 700; color: #b91c1c;">-' + formatRupiah(totalDiscount) + '</td>' : ''}
          <td class="num-rp" style="font-weight: 700;">${formatRupiah(totalRetail - totalDiscount)}</td>
          ${totalAddon > 0 ? '<td class="num-rp" style="font-weight: 700;">' + formatRupiah(totalAddon) + '</td>' : ''}
          <td class="num-rp" style="font-weight: 700; color: #111827;">${formatRupiah(totalPrice)}</td>
        </tr>
      </tbody>
    </table>

    <!-- Financial Summary (Right Aligned) -->
    <div class="summary-container">
      <div class="summary-table">
        <div class="summary-row">
          <span class="lbl">Harga Ecer</span>
          <span class="val num-rp">${formatRupiah(totalRetail)}</span>
        </div>
        ${
          totalDiscount > 0
            ? `<div class="summary-row">
          <span class="lbl">Diskon Mitra</span>
          <span class="val num-rp" style="color: #b91c1c;">-${formatRupiah(totalDiscount)}</span>
        </div>`
            : ''
        }
        ${
          totalAddon > 0
            ? `<div class="summary-row">
          <span class="lbl">Tambahan Harga</span>
          <span class="val num-rp">${formatRupiah(totalAddon)}</span>
        </div>`
            : ''
        }
        <div class="summary-row">
          <span class="lbl">Total Pesanan</span>
          <span class="val num-rp" style="font-weight: 700;">${formatRupiah(totalPrice)}</span>
        </div>
        <div class="summary-row">
          <span class="lbl">Biaya Pengiriman</span>
          <span class="val num-rp">${ongkir > 0 ? formatRupiah(ongkir) : 'Rp 0'}</span>
        </div>
        ${
          ongkir > 0 && splitShippingGroups.some((g) => g.ongkir > 0)
            ? splitShippingGroups
                .filter((g) => g.ongkir > 0)
                .map(
                  (g, idx) => `<div class="summary-row" style="font-size: 9px; color: #6b7280; padding-left: 8px;">
          <span class="lbl">• Alamat #${idx + 1} (${esc(g.recipient)}${g.courier ? ` · ${esc(g.courier)}` : ''})</span>
          <span class="val num-rp">${formatRupiah(g.ongkir)}</span>
        </div>`
                )
                .join('')
            : ''
        }
        <div class="summary-row bold">
          <span class="lbl">Total Pembayaran</span>
          <span class="val num-rp">${formatRupiah(totalDue)}</span>
        </div>
        ${
          receivedAmount > 0
            ? `<div class="summary-row">
          <span class="lbl">Sudah Dibayar</span>
          <span class="val num-rp">${formatRupiah(receivedAmount)}</span>
        </div>`
            : ''
        }
        <div class="summary-row bold">
          <span class="lbl">${isPaid ? 'Pelunasan' : 'Sisa Pembayaran'}</span>
          <span class="val num-rp">${formatRupiah(balanceDue)}</span>
        </div>
      </div>
    </div>

    <!-- RIWAYAT PEMBAYARAN: tanggal, rekening, jumlah transfer -->
    <div class="payment-section">
      <div class="section-label">Riwayat Pembayaran</div>
      <table class="payment-table">
        <thead>
          <tr>
            <th style="width: 24px; text-align: center;">No</th>
            <th style="width: 82px;">Tanggal</th>
            <th style="width: 160px;">Rekening</th>
            <th>Keterangan</th>
            <th style="width: 100px; text-align: right;">Jumlah TF</th>
          </tr>
        </thead>
        <tbody>
          ${
            paymentRows.length
              ? paymentRows
                  .map((row, index) => {
                    const state = row.verified ? 'Terverifikasi' : row.waiting ? 'Menunggu Verifikasi' : 'Belum dibayar';
                    const stateClass = row.verified ? 'ok' : row.waiting ? 'wait' : 'none';
                    return `<tr>
            <td style="text-align: center;">${index + 1}</td>
            <td>${row.date ? formatOrderDate(row.date) : '&mdash;'}</td>
            <td class="pay-rek">${
              row.bank
                ? String(row.bank).toLowerCase() === 'deposit'
                  ? `<strong>Deposit</strong><div>Saldo Deposit</div>`
                  : `<strong>${esc(row.bank)}</strong>${row.account ? `<div>${esc(row.account)}</div>` : ''}`
                : '&mdash;'
            }</td>
            <td><span class="pay-label">${esc(row.label)}</span><span class="pay-state ${stateClass}">${state}</span></td>
            <td class="num-rp" style="font-weight: 700;">${formatRupiah(row.amount)}</td>
          </tr>`;
                  })
                  .join('')
              : `<tr>
            <td colspan="5" style="text-align: center; color: #9ca3af;">Belum ada transfer tercatat untuk pesanan ini.</td>
          </tr>`
          }
          ${
            paymentRows.length
              ? `<tr class="pay-total">
            <td colspan="4" style="text-align: right; letter-spacing: 0.5px;">TOTAL TRANSFER</td>
            <td class="num-rp">${formatRupiah(totalTransfer)}</td>
          </tr>`
              : ''
          }
        </tbody>
      </table>
      <div class="pay-empty">
        Sisa tagihan: <strong class="num-rp" style="color: #111827;">${formatRupiah(balanceDue)}</strong>
        &nbsp;&middot;&nbsp; Status: <strong style="color: #111827;">${statusText}</strong>
      </div>
    </div>

    <!-- Footer Note -->
    <div class="footer-row">
      <span></span>
      <span>1/1</span>
    </div>

  </div>

</body>
</html>`;

  return html;
}

export function openInvoicePrintTab(order, bankAccounts = []) {
  if (!order) return;
  const html = buildInvoiceHTML(order, bankAccounts, { insideModal: false });
  const newWindow = window.open('', '_blank');
  if (newWindow) {
    newWindow.document.open();
    newWindow.document.write(html);
    newWindow.document.close();
  } else {
    alert('Pop-up jendela baru diblokir oleh browser Anda. Mohon izinkan pop-up untuk mencetak invoice.');
  }
}
