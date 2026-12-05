import {
  MKT,
  PAY,
  PROD,
  SHIP,
  addDays,
  fmtDate,
  num,
  orderOutstanding,
  orderStage,
  todayISO,
  toISO
} from './poCore';
import {
  DEFAULT_COLORS,
  DEFAULT_MODELS,
  DEFAULT_SIZES,
  DEFAULT_STORE
} from '../../data/mockData';
import { mapOrderToProjectOrder } from '../../services/adapters';
import {
  DEFAULT_DP_PCT,
  clampPercent,
  defaultStagePcts,
  dpPercentFor,
  stageLabelFor,
  stageRowsOf
} from '../../utils/terminScheme';

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80';

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6,
  jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12
};

export const parseProjectDate = (value) => {
  if (!value) return todayISO();
  const text = String(value);
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const parts = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (parts) {
    const month = MONTHS[parts[2].slice(0, 3).toLowerCase()] || 1;
    return `${parts[3]}-${String(month).padStart(2, '0')}-${String(parts[1]).padStart(2, '0')}`;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? todayISO() : toISO(parsed);
};

const longDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
};

const stageDate = (value) => (value ? parseProjectDate(value) : '');

// Susunan termin dianggap sah hanya bila >= 2 baris dan total persennya 100,
// sama seperti syarat TerminPlan di backend.
const cleanPaymentStages = (stages) => {
  const rows = stageRowsOf({ paymentStages: stages });
  if (!rows) return null;
  return rows.slice(0, 3).map((row) => ({ ...row, date: stageDate(row.date) }));
};

export const normalizePaymentStages = (stages) =>
  cleanPaymentStages(stages) ||
  defaultStagePcts().map((pct, index, total) => ({
    label: stageLabelFor(index, total.length),
    pct,
    date: ''
  }));

const slug = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'item';

const titleCase = (text) =>
  String(text || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

export const BRAND_LABELS = {
  coverme: 'Coverme Hijab',
  isa: 'Isa Luxury',
  kaen: 'Kaen Boutique',
  dalanova: 'Dalanova',
  babyjab: 'Babyjab Hijab'
};

export const prettyBrand = (raw, brandId) => {
  const text = String(raw || '').trim();
  if (text) return text;
  if (brandId && BRAND_LABELS[brandId]) return BRAND_LABELS[brandId];
  return 'Lainnya';
};

const brandIdOf = (name) => {
  return slug(name);
};

export const normalizeLevel = (level) => {
  if (!level) return '';
  const text = String(level).toLowerCase().trim();
  if (!text || text === 'guest' || text === 'retail') return '';
  if (text.includes('sub')) return 'Sub DB';
  if (text.includes('agen')) return 'Agen';
  if (text.includes('reseller')) return 'Reseller';
  if (text.includes('db') || text.includes('distributor')) return 'DB All';
  return '';
};

const splitMitraName = (raw) => {
  const text = String(raw || '').trim();
  const match = text.match(/^(.*?)\s*\((.*?)\)\s*$/);
  return match ? { name: match[1].trim(), city: match[2].trim() } : { name: text, city: '' };
};

const statusFlags = (status) => {
  // Parenthetical annotations like "(Validasi Selesai)" describe a sub-step,
  // they must not be read as the order being finished.
  const text = String(status || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const done = /\bselesai\b/.test(text);
  const shipped = done || text.includes('dikirim');
  const paid = (/\blunas\b/.test(text) && !text.includes('belum') && !text.includes('menunggu')) || done || text.includes('siap kirim');
  const rejected = text.includes('tolak') || text.includes('batal');
  const dpPaid = paid || text.includes('dp terbayar') || text.includes('diproses');
  return { done, shipped, paid, rejected, dpPaid };
};

const variantParts = (variant) => {
  const [color = '', model = '', size = ''] = String(variant || '').split('/').map((v) => v.trim());
  return { color, model, size };
};

const titleKey = (title) => String(title || '').trim().toLowerCase();

export const projectOrdersToCore = (projectOrders, { currentUser, seedMitra = [], products = [] } = {}) =>
  (projectOrders || []).map((order) => {
    const { name, city } = splitMitraName(order.mitraName);
    const orderCity = order.mitraCity || city;
    const seed = (seedMitra || []).find((m) => m.name.toLowerCase() === name.toLowerCase());
    const level = normalizeLevel(order.mitraLevel || seed?.level);
    const items = Array.isArray(order.items) && order.items.length ? order.items : [];
    const orderTitle = order.title || items[0]?.title;
    const matchedProduct =
      (products || []).find((p) => String(p.id) === String(items[0]?.productId ?? '__')) ||
      (products || []).find((p) => p.projectId && String(p.projectId) === String(items[0]?.productId ?? '__')) ||
      (products || []).find((p) => titleKey(p.title) === titleKey(orderTitle));
    const qty = items.reduce((sum, item) => sum + num(item.qty), 0) || num(order.qty) || 1;
    const subtotal =
      num(order.subtotal) ||
      num(order.total) ||
      items.reduce((sum, item) => sum + num(item.subtotal), 0);
    const price = items.length === 1 ? num(items[0].price) : Math.round(subtotal / Math.max(1, qty));
    const feeMitraNominal =
      num(order.feeMitraNominal) ||
      items.reduce((sum, item) => sum + num(item.feeNominal) * (num(item.qty) || 1), 0);
    const brandDiscountNominal =
      num(order.brandDiscountNominal) ||
      items.reduce((sum, item) => sum + num(item.brandDiscountNominal), 0);
    const feeCompanyNominal =
      num(order.feeCompanyNominal) || Math.max(0, brandDiscountNominal - feeMitraNominal);
    const gross =
      items.reduce(
        (sum, item) => sum + (num(item.basePrice) || num(item.price)) * (num(item.qty) || 1),
        0
      ) || subtotal + feeMitraNominal;
    const discountNominal = items.reduce((sum, item) => sum + num(item.discountNominal), 0);
    const discountPct =
      num(order.discountPct) ||
      (gross ? Math.round(((discountNominal || feeMitraNominal) / gross) * 100) : 0);
    // DP berasal dari jadwal termin (order, lalu katalog produk), bukan angka
    // tetap: produk boleh punya skema 2 atau 3 termin berbeda.
    const schemeDpPct = dpPercentFor(order, dpPercentFor(matchedProduct, DEFAULT_DP_PCT));
    const dpNominal = num(order.dpNominal) || Math.round((subtotal * schemeDpPct) / 100);
    const hasDp2 = Boolean(
      order.hasDp2 ||
      num(order.dp2Nominal) > 0 ||
      (Array.isArray(order.paymentStages) && order.paymentStages.length >= 3)
    );
    const dp2Pct = num(order.dp2Pct) || (hasDp2 && Array.isArray(order.paymentStages) && order.paymentStages[1] ? num(order.paymentStages[1].pct) : 0);
    const dp2Nominal = num(order.dp2Nominal) || (hasDp2 && dp2Pct > 0 ? Math.round((subtotal * dp2Pct) / 100) : 0);
    const flags = statusFlags(order.status);
    const date = parseProjectDate(order.date);
    const hasShipping = order.ongkir !== undefined && order.ongkir !== null && order.ongkir !== '';
    const aturSebelumKirim = order.aturSebelumKirim !== undefined
      ? Boolean(order.aturSebelumKirim)
      : (order.ongkir === 0 || !order.ongkir || String(order.courier || order.ekspedisi || '').includes('Sebelum'));
    const ongkir = aturSebelumKirim ? 0 : (hasShipping ? num(order.ongkir) : 0);
    const address = aturSebelumKirim
      ? (order.mitraAddress || order.address || order.recipientAddress || null)
      : (order.mitraAddress ||
         order.address ||
         order.recipientAddress ||
         (flags.dpPaid && orderCity ? `Kota ${orderCity}` : null));
    const invoice = order.orderNo || order.id || `INV-${Date.now()}`;
    const paymentPlan =
      cleanPaymentStages(order.paymentStages) ||
      cleanPaymentStages(matchedProduct?.paymentStages) ||
      (() => {
        const lastDate = parseProjectDate(
          order.pelunasanDueDate || matchedProduct?.pelunasanDueDate || order.closeDate
        );
        const pcts = defaultStagePcts(matchedProduct?.terminCount, schemeDpPct);
        return pcts
          .map((pct, index) => ({
            label: stageLabelFor(index, pcts.length),
            pct,
            date: index === pcts.length - 1 ? lastDate : parseProjectDate(order.date)
          }))
          .filter((stage) => stage.pct > 0);
      })();

    const core = {
      id: invoice,
      invoice,
      backendId: order.backendId ?? (Number.isInteger(order.id) ? order.id : null),
      invoiceId: order.invoiceId ?? null,
      invoiceNumber: order.invoiceNumber || '',
      dbStatus: order.dbStatus || '',
      dpInstallmentId: order.dpInstallmentId ?? null,
      dp2InstallmentId: order.dp2InstallmentId ?? null,
      pelunasanInstallmentId: order.pelunasanInstallmentId ?? null,
      hasDp2,
      installmentIds: order.installmentIds || {},
      addressId: order.addressId ?? null,
      addressObject: order.addressObject ?? null,
      variantId: items.find((item) => item.variantId)?.variantId ?? null,
      date,
      mitraId: order.mitraId || seed?.id || `m-${slug(name)}`,
      mitraName: name || currentUser?.name || 'Mitra',
      level,
      phone: order.mitraPhone || seed?.phone || currentUser?.phone || '',
      email: order.mitraEmail || '',
      brand: prettyBrand(order.brand || items[0]?.brand || matchedProduct?.brand),
      brand_id: order.brand_id ?? items[0]?.brand_id ?? matchedProduct?.brand_id ?? null,
      produkId: matchedProduct
        ? (String(matchedProduct.id).startsWith('p-') ? matchedProduct.id : `p-${matchedProduct.id}`)
        : `p-${slug(orderTitle)}`,
      produk: orderTitle || 'Pesanan PO',
      variant: items.map((i) => i.variant).filter(Boolean).join(' · ') || order.variant || '-',
      qty,
      price,
      discountPct,
      discountNominal: num(order.discountNominal) || discountNominal || feeMitraNominal,
      feeMitraNominal,
      brandDiscountNominal,
      feeCompanyNominal,
      subtotal,
      addonNominal:
        num(order.addonNominal) ||
        items.reduce((sum, item) => sum + num(item.addon) * num(item.qty), 0),
      dpPct: schemeDpPct,
      dpNominal,
      dp2Pct,
      dp2Nominal,
      terminCount: Number(order.terminCount) || paymentPlan.length || (hasDp2 ? 3 : 2),
      pelunasanNominal:
        order.pelunasanNominal !== undefined && order.pelunasanNominal !== null
          ? num(order.pelunasanNominal)
          : Math.max(0, subtotal - dpNominal - dp2Nominal),
      paymentStages: paymentPlan,
      // Rincian termin dari invoice backend (id installment, status, bukti) —
      // dipertahankan utuh supaya dashboard mitra & admin terhubung ke invoice.
      stageDetails: Array.isArray(order.paymentStages) ? order.paymentStages : (Array.isArray(order.stageDetails) ? order.stageDetails : null),
      invoiceOutstanding: order.invoiceOutstanding ?? null,
      dpStatus: order.dpStatus || (flags.rejected ? PAY.TOLAK : flags.dpPaid ? PAY.ACC : PAY.BELUM),
      dpProof: order.dpProof || '',
      dpPaymentId: order.dpPaymentId ?? null,
      dpBank: order.dpBank || '',
      dpBankAccount: order.dpBankAccount || '',
      dpNote: order.dpNote || '',
      isDpDeposit: Boolean(order.isDpDeposit),
      dpSubmittedAt: order.dpSubmittedAt ? parseProjectDate(order.dpSubmittedAt) : '',
      dpVerifiedBy: order.dpVerifiedBy || (flags.dpPaid ? 'Admin Finance' : ''),
      dpVerifiedAt: order.dpVerifiedAt ? parseProjectDate(order.dpVerifiedAt) : (flags.dpPaid ? date : ''),
      dpPaidAt: order.dpPaidAt || '',
      dp2Status: order.dp2Status || (flags.paid ? PAY.ACC : PAY.BELUM),
      dp2Proof: order.dp2Proof || '',
      dp2PaymentId: order.dp2PaymentId ?? null,
      dp2Bank: order.dp2Bank || '',
      dp2BankAccount: order.dp2BankAccount || '',
      dp2Note: order.dp2Note || '',
      isDp2Deposit: Boolean(order.isDp2Deposit),
      dp2SubmittedAt: order.dp2SubmittedAt ? parseProjectDate(order.dp2SubmittedAt) : '',
      dp2VerifiedBy: order.dp2VerifiedBy || (order.dp2Status === PAY.ACC ? 'Admin Finance' : ''),
      dp2VerifiedAt: order.dp2VerifiedAt ? parseProjectDate(order.dp2VerifiedAt) : '',
      dp2PaidAt: order.dp2PaidAt || '',
      pelunasanStatus: order.pelunasanStatus || (flags.paid ? PAY.ACC : PAY.BELUM),
      pelunasanProof: order.pelunasanProof || '',
      pelunasanPaymentId: order.pelunasanPaymentId ?? null,
      pelunasanBank: order.pelunasanBank || '',
      pelunasanBankAccount: order.pelunasanBankAccount || '',
      pelunasanNote: order.pelunasanNote || '',
      isPelunasanDeposit: Boolean(order.isPelunasanDeposit),
      pelunasanSubmittedAt: order.pelunasanSubmittedAt ? parseProjectDate(order.pelunasanSubmittedAt) : '',
      pelunasanVerifiedBy: order.pelunasanVerifiedBy || (flags.paid ? 'Admin Finance' : ''),
      pelunasanVerifiedAt: order.pelunasanVerifiedAt ? parseProjectDate(order.pelunasanVerifiedAt) : (flags.paid ? date : ''),
      pelunasanPaidAt: order.pelunasanPaidAt || '',
      ongkir,
      ongkirAt: order.ongkirAt ? parseProjectDate(order.ongkirAt) : (ongkir > 0 || flags.paid ? date : ''),
      ekspedisi: order.courier || (aturSebelumKirim ? 'Ditentukan Sebelum Pengiriman' : ''),
      aturSebelumKirim,
      weight: order.weight ? `${order.weight} kg` : `${Math.max(1, Math.round(qty * 0.4))} kg`,
      shippingNote: order.shippingNote || '',
      ongkirStatus: order.ongkirStatus || (flags.paid ? PAY.ACC : PAY.BELUM),
      ongkirProof: order.ongkirProof || '',
      ongkirPaymentId: order.ongkirPaymentId ?? null,
      ongkirBank: order.ongkirBank || '',
      ongkirBankAccount: order.ongkirBankAccount || '',
      ongkirNote: order.ongkirNote || '',
      isOngkirDeposit: Boolean(order.isOngkirDeposit),
      ongkirSubmittedAt: order.ongkirSubmittedAt ? parseProjectDate(order.ongkirSubmittedAt) : '',
      ongkirVerifiedBy: flags.paid ? 'Admin Finance' : '',
      ongkirVerifiedAt: order.ongkirVerifiedAt ? parseProjectDate(order.ongkirVerifiedAt) : (flags.paid ? date : ''),
      resi: order.trackingNumber || order.resi || '',
      senderName: order.senderName || '',
      senderPhone: order.senderPhone || '',
      senderNotes: order.senderNotes || '',
      shippedAt: order.shippedAt ? parseProjectDate(order.shippedAt) : (flags.shipped ? date : ''),
      receivedAt: order.receivedAt ? parseProjectDate(order.receivedAt) : (flags.done ? date : ''),
      shipStatus: flags.done
        ? SHIP.DITERIMA
        : flags.shipped
        ? SHIP.DIKIRIM
        : flags.paid && (!order.productionStatus || String(order.productionStatus).toLowerCase() === 'ready')
        ? SHIP.SIAP
        : SHIP.BELUM,
      marketingStatus: (() => {
        const raw = String(order.marketingStatus || '').trim().toUpperCase();
        if (['PENDING', 'MENUNGGU', 'MENUNGGU ACC'].includes(raw)) return MKT.PENDING;
        if (['ACC', 'APPROVED', 'DISETUJUI'].includes(raw)) return MKT.ACC;
        if (['TOLAK', 'DITOLAK', 'REJECTED'].includes(raw)) return MKT.TOLAK;
        if (order.marketingStatus) return order.marketingStatus;
        if (flags.rejected) return MKT.TOLAK;
        if (flags.dpPaid) return MKT.ACC;
        return MKT.PENDING;
      })(),

      marketingNote: order.marketingNote || '',
      marketingBy: order.marketingBy || (flags.dpPaid ? 'Admin Marketing' : ''),
      marketingAt: order.marketingAt ? parseProjectDate(order.marketingAt) : (flags.dpPaid ? date : ''),
      productionStatus: order.productionStatus || (flags.paid ? PROD.READY : flags.dpPaid ? PROD.RUN : PROD.QUEUE),
      readyAt: order.readyAt ? parseProjectDate(order.readyAt) : (!order.productionStatus && flags.paid ? date : ''),
      addressConfirmed: Boolean(order.addressConfirmed || (num(order.ongkir) > 0)),
      addressSubmitted: Boolean(order.addressSubmitted || (num(order.ongkir) > 0)),
      address,
      createdBy: 'Checkout Mitra',
      notes: order.note || '',
      revisionNote: '',
      cancelReason: flags.rejected ? (order.marketingNote || 'Pesanan ditolak/dibatalkan') : '',
      deletedAt: order.deletedAt ? parseProjectDate(order.deletedAt) : '',
      deletedBy: order.deletedBy || '',
      deleteReason: order.deleteReason || '',
      _projectMeta: {
        items,
        image: order.image,
        closeDate: order.closeDate,
        closeDateRaw: order.closeDateRaw || '',
        isClosedPO: order.isClosedPO,
        city: orderCity,
        mitraPhone: order.mitraPhone,
        pelunasanDueDate: order.pelunasanDueDate || matchedProduct?.pelunasanDueDate || '',
        // Rincian termin lengkap (id installment, status, bukti) dari invoice
        // backend — dipakai dashboard mitra untuk tagihan & upload bukti.
        paymentStagesDetailed: Array.isArray(order.paymentStages) ? order.paymentStages : null,
        installmentIds: order.installmentIds || {},
        invoiceOutstanding: order.invoiceOutstanding ?? null
      }
    };
    return core;
  });

export const projectOrderToCore = (order, options) => projectOrdersToCore([order], options)[0];

const SERVER_MONEY_FIELDS = [
  'subtotal',
  'qty',
  'price',
  'variant',
  'ongkir',
  'discountPct',
  'discountNominal',
  'addonNominal',
  'dpPct',
  'dpNominal',
  'hasDp2',
  'dp2Pct',
  'dp2Nominal',
  'dp2Status',
  'pelunasanNominal',
  'paymentStages',
  'stageDetails',
  'installmentIds',
  'dpInstallmentId',
  'dp2InstallmentId',
  'pelunasanInstallmentId',
  'invoiceId',
  'invoiceNumber',
  'invoiceOutstanding'
];

/**
 * Salinan order hasil rekrum server (payload /management/orders/{id}/invoice)
 * menjadi patch nominal untuk core order, supaya dashboard langsung memakai
 * angka server alih-alih hasil hitungan lokal.
 */
export const serverMoneyPatch = (payload) => {
  if (!payload || !Array.isArray(payload.items)) return null;

  const core = projectOrderToCore(mapOrderToProjectOrder(payload), {
    currentUser: {},
    seedMitra: [],
    products: []
  });

  return SERVER_MONEY_FIELDS.reduce((acc, key) => {
    if (core[key] !== undefined && core[key] !== null) acc[key] = core[key];
    return acc;
  }, {});
};

// Pesanan wajib menunjuk produk aslinya. Kalau produk belum ada di katalog
// (misalnya belum dipublikasikan), biarkan rujukan apa adanya supaya recap
// per produk tidak pernah menghitung pesanan untuk produk yang salah.
export const alignCoreOrdersToProducts = (coreOrders, coreProducts) => {
  const known = new Set((coreProducts || []).map((p) => String(p.id)));
  return (coreOrders || []).map((order) => {
    if (known.has(String(order.produkId))) return order;
    return { ...order, productUnlisted: true };
  });
};

const STATUS_META = {
  baru: ['Menunggu ACC Admin', 'bg-amber-100 text-amber-800'],
  produksi: ['DP Terbayar (Validasi Selesai)', 'bg-emerald-100 text-emerald-800'],
  alamat: ['Menunggu Alamat Mitra', 'bg-cyan-100 text-cyan-800'],
  ongkir: ['DP Terbayar (Validasi Selesai)', 'bg-emerald-100 text-emerald-800'],
  pelunasan: ['Menunggu Pelunasan', 'bg-indigo-100 text-indigo-800'],
  ongkir_bayar: ['Menunggu Pembayaran Ongkir', 'bg-orange-100 text-orange-800'],
  kirim: ['Lunas (Siap Kirim)', 'bg-green-100 text-green-800'],
  dikirim: ['Dikirim', 'bg-sky-100 text-sky-800'],
  selesai: ['Selesai', 'bg-emerald-100 text-emerald-800'],
  ditolak: ['Batal', 'bg-rose-100 text-rose-800']
};

const dpStatusMeta = (order) => {
  if (order.dpStatus === PAY.TOLAK) return ['Pembayaran Ditolak', 'bg-rose-100 text-rose-800'];
  if (order.dpStatus === PAY.MENUNGGU) return ['Menunggu Verifikasi DP', 'bg-sky-100 text-sky-800'];
  return ['Menunggu Pembayaran DP', 'bg-amber-100 text-amber-800'];
};

const buildProjectItems = (order) => {
  const meta = order._projectMeta || {};
  if (Array.isArray(meta.items) && meta.items.length) return meta.items;
  const parts = variantParts(order.variant);
  const dueDate = meta.pelunasanDueDate
    ? parseProjectDate(meta.pelunasanDueDate)
    : meta.closeDate
      ? parseProjectDate(meta.closeDate)
      : addDays(todayISO(), 30);
  const addon = num(order.addonNominal) ? Math.round(num(order.addonNominal) / Math.max(1, num(order.qty))) : 0;
  return [
    {
      id: `${order.invoice}-1`,
      title: order.produk,
      variant: order.variant,
      variation: parts.model,
      size: parts.size,
      color: parts.color,
      price: num(order.price),
      qty: num(order.qty),
      discountPct: num(order.discountPct),
      addon,
      addonTotal: addon * num(order.qty),
      subtotal: num(order.subtotal),
      dueDate: fmtDate(dueDate),
      image: meta.image || FALLBACK_IMAGE
    }
  ];
};

export const coreOrdersToProject = (coreOrders) =>
  (coreOrders || []).map((order) => {
    const meta = order._projectMeta || {};
    const stage = orderStage(order);
    const [status, statusColor] = stage === 'dp' ? dpStatusMeta(order) : STATUS_META[stage] || STATUS_META.baru;
    const mitraName = meta.city ? `${order.mitraName} (${meta.city})` : order.mitraName;
    return {
      id: order.invoice,
      orderNo: order.invoice,
      mitraName,
      mitraLevel: order.level,
      title: meta.originalTitle || order.produk,
      brand: meta.originalBrand || order.brand,
      date: fmtDate(order.date),
      status,
      statusColor,
      total: num(order.subtotal) + num(order.ongkir),
      dpNominal: num(order.dpNominal),
      dpPct: num(order.dpPct) || Math.round((num(order.dpNominal) / Math.max(1, num(order.subtotal))) * 100),
      hasDp2: !!order.hasDp2,
      dp2Nominal: num(order.dp2Nominal),
      dp2Pct: num(order.dp2Pct),
      dp2Status: order.dp2Status,
      dp2Proof: order.dp2Proof,
      dp2Bank: order.dp2Bank,
      dp2BankAccount: order.dp2BankAccount || '',
      dp2Note: order.dp2Note,
      dp2SubmittedAt: order.dp2SubmittedAt,
      dp2PaymentId: order.dp2PaymentId ?? null,
      dp2InstallmentId: order.dp2InstallmentId ?? null,
      isDp2Deposit: !!order.isDp2Deposit,
      pelunasanNominal:
        order.pelunasanNominal !== undefined && order.pelunasanNominal !== null
          ? num(order.pelunasanNominal)
          : Math.max(0, num(order.subtotal) - num(order.dpNominal) - num(order.dp2Nominal)),
      addonNominal: num(order.addonNominal),
      pelunasanDueDate: meta.pelunasanDueDate || '',
      sisaTagihan: orderOutstanding(order),
      ongkir: order.aturSebelumKirim ? 0 : num(order.ongkir),
      courier: order.ekspedisi || (order.aturSebelumKirim ? 'Ditentukan Sebelum Pengiriman' : '-'),
      aturSebelumKirim: order.aturSebelumKirim !== undefined
        ? Boolean(order.aturSebelumKirim)
        : (!num(order.ongkir) || num(order.ongkir) === 0 || String(order.ekspedisi || '').includes('Sebelum')),
      address: order.address || '',
      phone: order.phone || '',
      isClosedPO: !!meta.isClosedPO,
      closeDate: meta.closeDate || '-',
      image: meta.image || FALLBACK_IMAGE,
      items: buildProjectItems(order),
      dpStatus: order.dpStatus,
      dpProof: order.dpProof,
      dpBank: order.dpBank,
      dpBankAccount: order.dpBankAccount || '',
      dpNote: order.dpNote,
      dpSubmittedAt: order.dpSubmittedAt,
      dpPaymentId: order.dpPaymentId ?? null,
      isDpDeposit: !!order.isDpDeposit,
      pelunasanStatus: order.pelunasanStatus,
      pelunasanProof: order.pelunasanProof,
      pelunasanBank: order.pelunasanBank,
      pelunasanBankAccount: order.pelunasanBankAccount || '',
      pelunasanNote: order.pelunasanNote,
      pelunasanSubmittedAt: order.pelunasanSubmittedAt,
      pelunasanPaymentId: order.pelunasanPaymentId ?? null,
      isPelunasanDeposit: !!order.isPelunasanDeposit,
      ongkirStatus: order.ongkirStatus,
      ongkirProof: order.ongkirProof,
      ongkirBank: order.ongkirBank,
      ongkirBankAccount: order.ongkirBankAccount || '',
      ongkirNote: order.ongkirNote,
      ongkirSubmittedAt: order.ongkirSubmittedAt,
      ongkirPaymentId: order.ongkirPaymentId ?? null,
      isOngkirDeposit: !!order.isOngkirDeposit,
      marketingStatus: order.marketingStatus,
      marketingBy: order.marketingBy || '',
      marketingAt: order.marketingAt || '',
      marketingNote: order.marketingNote || '',
      stage,
      // === Keterhubungan invoice ↔ dashboard mitra ===
      paymentStages: meta.paymentStagesDetailed || order.stageDetails || null,
      installmentIds: meta.installmentIds || order.installmentIds || {},
      dpInstallmentId: order.dpInstallmentId ?? null,
      pelunasanInstallmentId: order.pelunasanInstallmentId ?? null,
      invoiceId: order.invoiceId ?? null,
      invoiceNumber: order.invoiceNumber || '',
      backendId: order.backendId ?? null,
      addressId: order.addressId ?? null,
      addressObject: order.addressObject ?? null,
      productionStatus: order.productionStatus || '',
      readyAt: order.readyAt || '',
      weight: order.weight ?? null,
      shippingNote: order.shippingNote || '',
      ongkirAt: order.ongkirAt || '',
      shippedAt: order.shippedAt || '',
      receivedAt: order.receivedAt || '',
      resi: order.resi || order.trackingNumber || '',
      trackingNumber: order.resi || order.trackingNumber || '',
      deletedAt: order.deletedAt || '',
      deletedBy: order.deletedBy || '',
      deleteReason: order.deleteReason || '',
      senderName: order.senderName || '',
      senderPhone: order.senderPhone || '',
      senderNotes: order.senderNotes || '',
      note: order.notes || '',
      closeDateRaw: meta.closeDateRaw || '',
      invoiceOutstanding: meta.invoiceOutstanding ?? order.invoiceOutstanding ?? null
    };
  });

const colorNameOf = (color) => (color && typeof color === 'object' ? color.name : color) || 'Default';
const colorHexOf = (color) => (color && typeof color === 'object' ? color.hex : '') || '#CBD5E1';

export const projectProductsToCore = (products) =>
  (products || []).map((product) => {
    const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : DEFAULT_SIZES;
    const colors = Array.isArray(product.colors) && product.colors.length ? product.colors : DEFAULT_COLORS;
    const models = Array.isArray(product.models) && product.models.length ? product.models : DEFAULT_MODELS;
    const basePrice = num(product.price);
    const priceFor = (value) => (value != null && value !== '' ? num(value) : basePrice);
    // Varian asli dari database (punya id angka) wajib dipertahankan: id itulah yang
    // dipakai checkout dan sinkronisasi stok. Kombinasi model x warna x ukuran hanya
    // dipakai untuk produk yang belum punya varian tersimpan.
    const savedVariants = (Array.isArray(product.variants) ? product.variants : [])
      .filter((v) => v != null && (Number.isFinite(Number(v?.id)) || v?.size || v?.color || v?.model))
      .map((v) => ({
        id: Number.isFinite(Number(v?.id)) && Number(v.id) > 0 ? Number(v.id) : v.id,
        color: v.color || 'Default',
        model: v.model || 'Reguler',
        size: String(v.size ?? ''),
        sku: v.sku || '',
        price: priceFor(v.price),
        addon: num(v.addon ?? v.addon_fee),
        quota: v.quota != null ? num(v.quota) : num(v.stock),
        stock: v.stock != null ? num(v.stock) : num(v.quota),
        used: num(v.used),
        is_active: v.is_active !== undefined ? !!v.is_active : true
      }));

    const combos = [];
    if (savedVariants.length) {
      combos.push(...savedVariants);
    } else {
      models.forEach((model, mi) => {
        const modelPrice = model.price != null && model.price !== '' ? num(model.price) : basePrice;
        const modelAddon = num(model.addon);
        colors.forEach((color, ci) => {
          sizes.forEach((size, si) => {
            combos.push({
              id: `v-${product.id}-${mi}-${ci}-${si}`,
              color: colorNameOf(color),
              model: model.name || 'Reguler',
              size: String(size),
              sku: '',
              price: modelPrice,
              addon: modelAddon,
              quota: 0,
              used: 0,
              is_active: true
            });
          });
        });
      });
    }
    const stockQuota = num(product.stockQuota);
    const hasPerVariantQuota = savedVariants.length > 0 && savedVariants.some((v) => v.quota > 0 || v.stock > 0);
    let variants;
    if (hasPerVariantQuota) {
      variants = combos.map((variant) => ({
        ...variant,
        quota: variant.quota > 0 ? variant.quota : variant.stock
      }));
    } else {
      const totalQuota = Math.max(stockQuota, combos.length);
      const baseQuota = Math.floor(totalQuota / Math.max(1, combos.length));
      const remainder = totalQuota - baseQuota * combos.length;
      variants = combos.map((variant, index) => ({
        ...variant,
        quota: Math.max(1, baseQuota + (index < remainder ? 1 : 0))
      }));
    }
    const rawCloseCandidate = product.closeDate || (product.tutupPO && product.tutupPO !== '-' ? product.tutupPO : '') || (product.tutupPODetail && product.tutupPODetail !== '-' ? product.tutupPODetail : '');
    const closeDate = rawCloseCandidate ? parseProjectDate(rawCloseCandidate) : '';
    const closeTimeMatch = String(product.tutupPODetail || product.tutupPO || '').match(/pukul\s+(\d{1,2}:\d{2})/i);
    const rawSeries = product.rawSeries !== undefined ? product.rawSeries : (product.articleCode || '');
    const readyEstText = product.estimatedShipmentText || (product.estimatedShipment && product.estimatedShipment !== '-' ? product.estimatedShipment : '') || product.shipmentIso || '-';
    const resolvedOptions = product.options && typeof product.options === 'object'
      ? {
          models: Array.isArray(product.options.models) && product.options.models.length ? product.options.models : models.map((model) => ({ name: model.name || 'Reguler' })),
          sizes: Array.isArray(product.options.sizes) && product.options.sizes.length ? product.options.sizes.map((s) => String(s)) : sizes.map((size) => String(size)),
          colors: Array.isArray(product.options.colors) && product.options.colors.length ? product.options.colors : colors.map((color) => ({ name: colorNameOf(color), hex: colorHexOf(color) }))
        }
      : {
          models: models.map((model) => ({ name: model.name || 'Reguler' })),
          sizes: sizes.map((size) => String(size)),
          colors: colors.map((color) => ({ name: colorNameOf(color), hex: colorHexOf(color) }))
        };
    return {
      id: `p-${product.id}`,
      projectId: product.id,
      title: product.title,
      brand: prettyBrand(product.brand, product.brandId),
      brand_id: product.brand_id ?? product.backendMeta?.brandId ?? null,
      brandId: product.brandId || null,
      category: typeof product.category === 'object' ? (product.category?.name || '') : (product.category || ''),
      category_id: product.category_id ?? product.backendMeta?.categoryId ?? null,
      po_batch_id: product.po_batch_id ?? product.backendMeta?.batch?.id ?? null,
      batch: product.batch || product.backendMeta?.batch?.name || '',
      series: rawSeries,
      rawSeries,
      materialDetail: product.materialDetail || product.material || '',
      saleQuota: product.saleQuota != null ? product.saleQuota : '',
      price: num(product.price),
      hpp: Math.round(num(product.price) * 0.62),
      isSale: !!product.isSale,
      discountPercent: num(product.discountPercent) || 0,
      originalPrice: num(product.originalPrice) || 0,
      openDate: product.openDate ? parseProjectDate(product.openDate) : '',
      closeDate,
      closeTime: product.closeTime || (closeTimeMatch ? closeTimeMatch[1] : ''),
      status: product.status === 'closed' || product.status === 'closed_po' || product.isClosedPO === true ? 'closed' : 'open',
      readyEstimate: readyEstText,
      shipmentIso: product.shipmentIso || null,
      estimatedShipmentText: product.estimatedShipmentText || null,
      terms: `DP ${dpPercentFor(product)}% saat checkout · pelunasan sebelum kirim`,
      dpPct: clampPercent(dpPercentFor(product)),
      pelunasanDueDate: product.pelunasanDueDate ? parseProjectDate(product.pelunasanDueDate) : '',
      paymentStages: normalizePaymentStages(product.paymentStages),
      description: product.description || product.descriptionDetailed?.summary || '',
      image: product.image || FALLBACK_IMAGE,
      image2: product.image2 || product.thumbnails?.[1] || '',
      image3: product.image3 || product.thumbnails?.[2] || '',
      image4: product.image4 || product.thumbnails?.[3] || '',
      image5: product.image5 || product.thumbnails?.[4] || '',
      image6: product.image6 || product.thumbnails?.[5] || '',
      thumbnails: Array.isArray(product.thumbnails) && product.thumbnails.length ? product.thumbnails : [product.image || FALLBACK_IMAGE],
      reelUrl: product.reelUrl || product.reel_url || product.videoUrl || '',
      videoUrl: product.videoUrl || product.reelUrl || product.reel_url || '',
      createdAt: todayISO(),
      options: resolvedOptions,
      variants
    };
  });

export const coreProductsToProject = (coreProducts, prevProducts) => {
  const byId = new Map((prevProducts || []).map((p) => [String(p.id), p]));
  const byBackendId = new Map(
    (prevProducts || [])
      .filter((p) => p.backendId)
      .map((p) => [String(p.backendId), p])
  );
  return (coreProducts || []).map((product) => {
    const pBackendId = product.backendId || (Number.isInteger(Number(product.id)) ? Number(product.id) : null);
    const baseId = product.projectId != null ? String(product.projectId) : `proj-${product.id}`;
    const base =
      (pBackendId ? byBackendId.get(String(pBackendId)) : null) ||
      (product.projectId ? byId.get(String(product.projectId)) : null) ||
      byId.get(String(product.id)) ||
      byId.get(baseId);
    const brandName = String(product.brand || base?.brand || '').trim();
    const brandId = brandIdOf(product.brand || base?.brand);
    const variants = product.variants || [];
    const colors = [...new Set(variants.map((v) => v.color).filter(Boolean))];
    const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))];
    const options = product.options || {};
    const optionModels = Array.isArray(options.models) && options.models.length ? options.models : null;
    const optionSizes = Array.isArray(options.sizes) && options.sizes.length ? options.sizes : null;
    const optionColors = Array.isArray(options.colors) && options.colors.length ? options.colors : null;
    const variantPrices = variants
      .filter((v) => v?.price != null && v?.price !== '')
      .map((v) => num(v.price));
    const basePrice = variantPrices.length ? Math.min(...variantPrices) : num(product.price);
    const maxPrice = variantPrices.length ? Math.max(...variantPrices) : basePrice;
    const priceOfVariant = (v) => (v?.price != null && v?.price !== '' ? num(v.price) : basePrice);
    const addonOfVariant = (v) => num(v?.addon);
    const modelNames = [
      ...new Set([...(optionModels || []).map((m) => m.name), ...variants.map((v) => v.model)].filter(Boolean))
    ];
    const models = modelNames.map((name) => ({ name }));
    // Opsi katalog tetap jadi acuan, varian tambahan (warna/model/ukuran baru) tetap bisa dipilih
    const mergedModels = models;
    const mergedSizes = [...(optionSizes || sizes)];
    sizes.forEach((s) => {
      if (!mergedSizes.includes(s)) mergedSizes.push(s);
    });
    const mergedColors = [...(optionColors || [])];
    colors.forEach((name) => {
      if (!mergedColors.some((c) => c.name === name)) mergedColors.push({ name, hex: '#CBD5E1' });
    });
    const quotaSum = variants.reduce((sum, v) => sum + num(v.quota), 0);
    const stages =
      cleanPaymentStages(product.paymentStages) ||
      cleanPaymentStages(base?.paymentStages) ||
      normalizePaymentStages();
    const dpPct = dpPercentFor({
      paymentStages: product.paymentStages || base?.paymentStages,
      dpPct: product.dpPct ?? base?.dpPct
    });
    const finalId = pBackendId || base?.id || product.id || baseId;
    return {
      ...(base || {}),
      id: finalId,
      backendId: pBackendId || base?.backendId || null,
      title: product.title,
      series: product.series !== undefined ? product.series : (base?.rawSeries ?? base?.series ?? 'PRE-ORDER COLLECTION • 2027 SERIES'),
      rawSeries: product.rawSeries !== undefined ? product.rawSeries : (product.series !== undefined ? product.series : (base?.rawSeries ?? '')),
      sku: base?.sku || product.title,
      materialDetail: product.materialDetail !== undefined ? product.materialDetail : (base?.materialDetail || base?.material || ''),
      material: product.materialDetail !== undefined ? product.materialDetail : (base?.material || base?.materialDetail || ''),
      saleQuota: product.saleQuota !== undefined ? product.saleQuota : (base?.saleQuota ?? ''),
      brand: brandName,
      brand_id: product.brand_id ?? base?.brand_id ?? null,
      brandId,
      category: typeof product.category === 'object' ? (product.category?.name || '') : (product.category || ''),
      category_id: product.category_id ?? base?.category_id ?? null,
      po_batch_id: product.po_batch_id ?? base?.po_batch_id ?? null,
      batch: product.batch ?? base?.batch ?? '',
      price: basePrice,
      priceMin: basePrice,
      priceMax: maxPrice,
      originalPrice: product.originalPrice ? num(product.originalPrice) : (base?.originalPrice || (product.isSale && product.discountPercent ? Math.round(basePrice / (1 - num(product.discountPercent) / 100)) : Math.round(basePrice * 1.2))),
      discountPercent: product.discountPercent != null ? num(product.discountPercent) : (base?.discountPercent || 0),
      isSale: product.isSale !== undefined ? !!product.isSale : (base?.isSale !== undefined ? !!base.isSale : false),
      status: product.status === 'closed' || product.status === 'closed_po' || product.isClosedPO === true ? 'closed_po' : 'pre_order',
      isClosedPO: product.status === 'closed' || product.status === 'closed_po' || product.isClosedPO === true,
      statusLabel: product.status === 'closed' || product.status === 'closed_po' || product.isClosedPO === true ? 'PO Ditutup' : 'Open Pre-Order',
      tutupPO: longDate(product.closeDate),
      closeTime: product.closeTime || base?.closeTime || '',
      tutupPODetail: product.closeTime
        ? `${longDate(product.closeDate)} pukul ${product.closeTime} WIB`
        : base?.tutupPODetail || `${longDate(product.closeDate)} pukul 23:59 WIB`,
      estimatedShipment: product.readyEstimate || '-',
      shipmentIso: product.shipmentIso !== undefined ? product.shipmentIso : (base?.shipmentIso ?? null),
      estimatedShipmentText: product.estimatedShipmentText !== undefined ? product.estimatedShipmentText : (product.readyEstimate && product.readyEstimate !== '-' ? product.readyEstimate : (base?.estimatedShipmentText ?? null)),
      overlayText: `Tutup PO ${longDate(product.closeDate)}`,
      minDpPercent: dpPct,
      dpPct,
      terminCount: stages.length,
      pelunasanDueDate: product.pelunasanDueDate !== undefined ? product.pelunasanDueDate : (base?.pelunasanDueDate || ''),
      openDate: product.openDate !== undefined ? product.openDate : (base?.openDate || ''),
      stockQuota: quotaSum,
      paymentStages: stages,
      options: product.options || base?.options,
      models: mergedModels.length ? mergedModels : DEFAULT_MODELS,
      sizes: mergedSizes.length ? mergedSizes : DEFAULT_SIZES,
      colors: mergedColors.length ? mergedColors : DEFAULT_COLORS,
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku || '',
        color: v.color,
        model: v.model,
        size: String(v.size ?? ''),
        price: priceOfVariant(v),
        addon: addonOfVariant(v),
        quota: num(v.quota ?? v.stock),
        stock: num(v.stock ?? v.quota),
        is_active: v.is_active !== undefined ? !!v.is_active : true
      })),
      image: product.image || base?.image || FALLBACK_IMAGE,
      image2: product.image2 !== undefined ? product.image2 : (base?.image2 || ''),
      image3: product.image3 !== undefined ? product.image3 : (base?.image3 || ''),
      image4: product.image4 !== undefined ? product.image4 : (base?.image4 || ''),
      image5: product.image5 !== undefined ? product.image5 : (base?.image5 || ''),
      image6: product.image6 !== undefined ? product.image6 : (base?.image6 || ''),
      thumbnails: Array.isArray(product.thumbnails) && product.thumbnails.length ? product.thumbnails : (base?.thumbnails || [product.image || FALLBACK_IMAGE]),
      reelUrl: product.reelUrl !== undefined ? product.reelUrl : (product.reel_url !== undefined ? product.reel_url : (base?.reelUrl || '')),
      videoUrl: product.videoUrl !== undefined ? product.videoUrl : (product.reelUrl || base?.videoUrl || ''),
      description: product.description !== undefined ? product.description : (base?.description || ''),
      descriptionDetailed: {
        ...(base?.descriptionDetailed || {}),
        summary: product.description !== undefined ? product.description : (base?.descriptionDetailed?.summary || '')
      },
      store: base?.store || DEFAULT_STORE
    };
  });
};

const BRAND_METAS = {
  'Coverme Hijab': { supplier: 'Gaya Hijab Factory', address: 'Solo', discountDBAll: 30, discountSubDB: 25, discountAgen: 20, discountReseller: 15 },
  'Isa Luxury': { supplier: 'Hana Textile', address: 'Bandung', discountDBAll: 30, discountSubDB: 25, discountAgen: 20, discountReseller: 15 },
  'Kaen Boutique': { supplier: 'Sentra Konveksi Pekalongan', address: 'Pekalongan', discountDBAll: 30, discountSubDB: 25, discountAgen: 20, discountReseller: 15 },
  'Dalanova': { supplier: 'Garmen Nusantara Bogor', address: 'Bogor', discountDBAll: 30, discountSubDB: 25, discountAgen: 20, discountReseller: 15 },
  'Babyjab Hijab': { supplier: 'Bandung Garment', address: 'Bandung', discountDBAll: 30, discountSubDB: 25, discountAgen: 20, discountReseller: 15 }
};

export const projectBrandsToCore = (brands) =>
  (brands || [])
    .filter((brand) => brand.id !== 'all')
    .map((brand) => {
      const meta = BRAND_METAS[brand.name] || {};
      return {
        id: brand.id,
        name: brand.name,
        supplier: brand.supplier || meta.supplier || 'Gaya Hijab Factory',
        address: brand.address || meta.address || 'Solo',
        discountType: brand.discountType || 'pct',
        discountValue: brand.discountValue ?? meta.discountValue ?? 30,
        feeType: brand.feeType || 'pct',
        discountDBAll: brand.discountDBAll ?? meta.discountDBAll ?? 30,
        discountSubDB: brand.discountSubDB ?? meta.discountSubDB ?? 25,
        discountAgen: brand.discountAgen ?? meta.discountAgen ?? 20,
        discountReseller: brand.discountReseller ?? meta.discountReseller ?? 15,
        active: true,
        createdAt: todayISO()
      };
    });

export const coreBrandsToProject = (coreBrands, prevBrands) => {
  const prev = (prevBrands || []).filter((b) => b.id !== 'all');
  const byId = new Map(prev.map((b) => [String(b.id), b]));
  const rows = (coreBrands || []).map((brand) => {
    const slugId = slug(brand.name);
    const resolvedCount = brand.count ?? brand.products_count ?? (byId.get(String(slugId))?.count ?? byId.get(String(brand.id))?.count ?? 0);
    return {
      id: slugId,
      rawId: brand.id,
      backendId: brand.backendId || brand.id,
      name: brand.name,
      logo: brand.logo || null,
      count: resolvedCount
    };
  });
  return [{ id: 'all', name: 'Semua Brand', count: rows.reduce((sum, b) => sum + b.count, 0) }, ...rows];
};

export const buildMitraList = (coreOrders, seedMitra, currentUser) => {
  const map = new Map();
  (seedMitra || []).forEach((mitra) => map.set(mitra.name.toLowerCase(), { ...mitra }));
  (coreOrders || []).forEach((order) => {
    const key = String(order.mitraName || '').toLowerCase();
    if (!key) return;
    const existing = map.get(key);
    map.set(key, {
      id: order.mitraId || existing?.id || `m-${slug(order.mitraName)}`,
      name: order.mitraName,
      level: normalizeLevel(order.level || existing?.level),
      phone: order.phone || existing?.phone || '',
      city: order._projectMeta?.city || existing?.city || '',
      address: existing?.address || '',
      active: existing?.active ?? true,
      deposit: existing?.deposit || 0,
      joinedAt: existing?.joinedAt || order.date
    });
  });
  const isMitraUser =
    currentUser?.name &&
    (!currentUser.roleId || currentUser.roleId === 'mitra') &&
    !['owner', 'finance', 'marketing'].includes(String(currentUser.role || '').toLowerCase());

  if (isMitraUser) {
    const key = currentUser.name.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        id: `m-${slug(currentUser.name)}`,
        name: currentUser.name,
        level: normalizeLevel(currentUser.level || currentUser.role || 'DB All'),
        phone: currentUser.phone || '',
        city: currentUser.city || '',
        address: currentUser.address || '',
        active: true,
        deposit: 0,
        joinedAt: todayISO()
      });
    }
  }
  return [...map.values()];
};

export const couriersToCore = (couriers) =>
  (couriers || []).map((courier) => ({
    ...courier,
    code: courier.code || String(courier.name || '').slice(0, 3).toUpperCase(),
    createdAt: courier.createdAt || todayISO()
  }));

export const paymentToCorePatch = (order, payment) => {
  const stageHint = String(payment?.stage || '').toLowerCase();
  const title = String(payment?.title || '').toLowerCase();
  const isDp2Hint =
    stageHint === 'dp2' ||
    stageHint === 'dp 2' ||
    stageHint.startsWith('cicilan') ||
    title.includes('dp 2') ||
    title.includes('dp2') ||
    title.includes('cicilan');
  const kind = isDp2Hint
    ? 'dp2'
    : ['dp', 'pelunasan', 'ongkir'].includes(stageHint)
      ? stageHint
      : title.includes('ongkir')
        ? 'ongkir'
        : title.includes('pelunasan') || title.includes('lunas')
          ? 'pelunasan'
          : title.includes('dp')
            ? 'dp'
            : !order.dpStatus || order.dpStatus !== PAY.ACC
              ? 'dp'
              : order.hasDp2 && order.dp2Status !== PAY.ACC
                ? 'dp2'
                : order.pelunasanStatus !== PAY.ACC
                  ? 'pelunasan'
                  : 'ongkir';

  if (kind === 'dp') {
    return {
      dpStatus: PAY.MENUNGGU,
      dpProof: payment.image || '',
      dpNominal: num(payment.nominal) || order.dpNominal,
      dpBank: payment.bank || '',
      dpNote: payment.note || '',
      dpSubmittedAt: todayISO(),
      ...(payment.paymentId ? { dpPaymentId: payment.paymentId } : {})
    };
  }
  if (kind === 'dp2') {
    return {
      dp2Status: PAY.MENUNGGU,
      dp2Proof: payment.image || '',
      dp2Nominal: num(payment.nominal) || order.dp2Nominal,
      dp2Bank: payment.bank || '',
      dp2Note: payment.note || '',
      dp2SubmittedAt: todayISO(),
      ...(payment.paymentId ? { dp2PaymentId: payment.paymentId } : {})
    };
  }
  if (kind === 'pelunasan') {
    return {
      pelunasanStatus: PAY.MENUNGGU,
      pelunasanProof: payment.image || '',
      pelunasanSubmittedNominal: num(payment.nominal),
      pelunasanBank: payment.bank || '',
      pelunasanNote: payment.note || '',
      pelunasanSubmittedAt: todayISO(),
      ...(payment.paymentId ? { pelunasanPaymentId: payment.paymentId } : {})
    };
  }
  return {
    ongkirStatus: PAY.MENUNGGU,
    ongkirProof: payment.image || '',
    ongkirSubmittedNominal: num(payment.nominal),
    ongkirBank: payment.bank || '',
    ongkirNote: payment.note || '',
    ongkirSubmittedAt: todayISO(),
    ...(payment.paymentId ? { ongkirPaymentId: payment.paymentId } : {})
  };
};

export const projectPaymentToCoreOrder = (coreOrders, payment) => {
  const orderNo = String(payment?.orderNo || '');
  return (coreOrders || []).map((order) => {
    if (order.invoice !== orderNo && !orderNo.includes(order.invoice)) return order;
    return { ...order, ...paymentToCorePatch(order, payment) };
  });
};

export const paymentToDeposit = (payment) => ({
  id: `dep-${payment.id || Date.now()}`,
  date: parseProjectDate(payment.date),
  mitraName: String(payment.mitraName || 'Mitra').replace(/\s*\(.*\)\s*$/, ''),
  nominal: num(payment.nominal),
  bank: payment.bank || '-',
  proof: payment.image || '',
  status: PAY.MENUNGGU,
  verifiedBy: '',
  note: payment.note || 'Top up deposit saldo mitra'
});

export const exportAt = longDate;
