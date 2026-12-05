import React, { useState, useRef, useEffect, useMemo } from 'react';
import { api, tokenStore, mediaUrl } from '../../../services/api';
import AddProductModal from './AddProductModal';
import DeleteConfirmModal from './DeleteConfirmModal';
import SplitAddressModal from './SplitAddressModal';
import AddressFormModal from '../../AddressFormModal';
import InvoiceModal from '../../InvoiceModal';
import { openInvoicePrintTab } from '../../../utils/printInvoice';
import { dpPercentFor } from '../../../utils/terminScheme';
import { getStoredAddresses, syncAddressBookFromApi, formatFullAddress, pushAddressBookItem } from './mitraAddressBook';
import { formatDisplayDate, dbId } from '../../../services/adapters';
import { formatRupiah } from '../../../utils/formatRupiah';

const formatDateIndo = (val) => {
  if (!val || val === '-' || val === '—') return '-';
  const formatted = formatDisplayDate(val);
  return formatted === '—' ? '-' : formatted;
};
import {
  PrinterIcon,
  CheckIcon,
  PencilIcon,
  TrashIcon,
  MapPinIcon,
  TruckIcon,
  XIcon,
  CameraIcon,
  CopyIcon,
  DocumentTextIcon,
  EyeIcon,
  AlertTriangleIcon,
  ClockIcon,
  InfoIcon,
  WalletIcon,
  CreditCardIcon,
  PlusIcon
} from '../../Icons';

export default function OrderDetailView({
  order,
  onBack,
  onSelectTab,
  onUploadPayment,
  onPayWithDeposit,
  currentUser,
  products = [],
  brands = [],
  isClosedPOProp,
  adminBankAccounts = [],
  adminCouriers = [],
  orderInvoice,
  onUpdateOrder
}) {
  // PO open/close status is strictly determined by Admin (not toggleable by Mitra)
  const statusStr = String(order?.status || '').toLowerCase();
  const isStatusClosed =
    statusStr.includes('siap kirim') ||
    statusStr.includes('dikirim') ||
    statusStr.includes('selesai') ||
    statusStr.includes('batal') ||
    statusStr.includes('closed') ||
    statusStr.includes('ditutup');

  const batchDatePassed =
    Boolean(order?.closeDateRaw) && new Date(order.closeDateRaw).getTime() < Date.now();

  const isClosedPO =
    (typeof isClosedPOProp === 'boolean'
      ? isClosedPOProp || (order?.isClosedPO ?? false)
      : (order?.isClosedPO ?? false)) ||
    isStatusClosed ||
    batchDatePassed;

  const userBalance = Number(String(currentUser?.balance || '').replace(/[^0-9]/g, '')) || 0;
  const userBalanceFormatted = currentUser?.balance || 'Rp 0';

  const isPendingAcc =
    order?.marketingStatus === 'PENDING' ||
    order?.stage === 'baru' ||
    String(order?.status || '').toLowerCase().includes('menunggu acc');

  const [selectedBillingAddress, setSelectedBillingAddress] = useState(null);

  const primaryAddress = useMemo(() => {
    if (selectedBillingAddress) return selectedBillingAddress;
    if (order?.addressObject) return order.addressObject;
    const list = getStoredAddresses();
    if (order?.addressId) {
      const found = list.find((a) => String(a.id) === String(order.addressId));
      if (found) return found;
    }
    const def = list.find((a) => a.isDefault || a.isPrimary);
    if (def) return def;
    if (list.length > 0) return list[0];
    if (order?.address) {
      return {
        id: order?.addressId || 'main',
        recipient: order.mitraName || currentUser?.name || 'Penerima',
        phone: order.mitraPhone || order.phone || '',
        address: order.address,
        city: order.mitraCity || ''
      };
    }
    if (currentUser?.address) {
      return {
        id: 'user-default',
        recipient: currentUser.name || 'Penerima',
        phone: currentUser.phone || '',
        address: currentUser.address,
        city: currentUser.city || ''
      };
    }
    return null;
  }, [selectedBillingAddress, order?.addressObject, order?.addressId, order?.address, order?.mitraName, order?.mitraPhone, order?.phone, order?.mitraCity, currentUser]);

  const setPrimaryAddress = (addr) => {
    setSelectedBillingAddress(addr);
    if (onUpdateOrder) {
      onUpdateOrder({
        addressId: addr?.id,
        addressObject: addr,
        billingAddress: addr,
        invoice: orderInvoice || order?.orderNo || order?.id
      });
    }
  };

  // Identitas pengirim pada label dropship (nama toko, telepon, catatan).
  // Hanya bisa disunting selama alamat belum terkunci oleh konfirmasi.
  const firstSavedSplit = (order?.items || []).flatMap((it) => it.splits || []).find((s) => s?.senderName || s?.senderPhone);
  const [senderIdentity, setSenderIdentity] = useState({
    name: order?.senderName || firstSavedSplit?.senderName || currentUser?.name || 'Afatharshop',
    phone: order?.senderPhone || firstSavedSplit?.senderPhone || currentUser?.phone || '',
    notes: order?.senderNotes || firstSavedSplit?.senderNotes || ''
  });
  const [isEditingSender, setIsEditingSender] = useState(false);

  // Dynamic products list inside this order
  const [items, setItems] = useState(() => {
    const rawItems = order?.items || [];
    const hasSplits = rawItems.some((item) => item.splits && item.splits.length > 0);
    if (hasSplits) return rawItems;

    const hasExplicitCheckoutAddress = !order?.aturSebelumKirim && Boolean(order?.addressId || order?.addressObject);
    if (hasExplicitCheckoutAddress && primaryAddress) {
      const courierObj = order?.courier
        ? { id: order.courier.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: order.courier }
        : null;

      return rawItems.map((item) => {
        const qty = Number(item.qty) || 1;
        return {
          ...item,
          splits: [
            {
              id: Date.now() + Math.floor(Math.random() * 1000),
              address: primaryAddress,
              qty,
              weight: qty * (Number(item.unitWeight) || 300),
              senderName: senderIdentity.name,
              senderPhone: senderIdentity.phone,
              senderNotes: senderIdentity.notes,
              courier: courierObj
            }
          ]
        };
      });
    }
    return rawItems;
  });

  // Ekspedisi selection (without hardcoded price)
  const [selectedCourier, setSelectedCourier] = useState(order?.courier || '');
  const [isCourierModalOpen, setIsCourierModalOpen] = useState(false);

  // Bank accounts updated by Admin Finance
  const bankAccountsList =
    adminBankAccounts && adminBankAccounts.length > 0
      ? adminBankAccounts
          .filter((b) => b.active !== false)
          .map((b) => ({
            id: b.backendId ?? b.id,
            name: `${b.bank}: ${b.accountNo} a.n ${b.holder}`,
            bank: b.bank,
            accountNo: b.accountNo,
            holder: b.holder
          }))
      : [];

  // Master ekspedisi updated dynamically by Admin Marketing / Finance
  const availableCouriers = useMemo(() => {
    const fallback = [
      'JNE Trucking (JTR)',
      'J&T Cargo',
      'Dakota Cargo',
      'SiCepat Cargo / Gokil',
      'Pos Indonesia Pos Reguler'
    ];
    const base =
      adminCouriers && adminCouriers.length > 0
        ? adminCouriers.filter((c) => c.active !== false).map((c) => c.name).filter(Boolean)
        : [];
    const merged = base.length > 0 ? [...base] : [...fallback];
    const seen = new Set(merged.map((n) => String(n).trim().toLowerCase()));
    const addExtra = (name) => {
      const s = String(name || '').trim();
      if (!s || s === '-' || s === '—' || s.toLowerCase().includes('ditentukan sebelum')) return;
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(s);
      }
    };
    addExtra(order?.courier);
    items.forEach((it) => (it.splits || []).forEach((sp) => addExtra(sp?.courier?.name)));
    return merged;
  }, [adminCouriers, order?.courier, items]);

  // Modal States
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTargetItem, setDeleteTargetItem] = useState(null);
  const [allocationAddress, setAllocationAddress] = useState(null);
  const [isAddressPickerOpen, setIsAddressPickerOpen] = useState(false);
  const [isNewAddressModalOpen, setIsNewAddressModalOpen] = useState(false);
  const [pickingAddressFor, setPickingAddressFor] = useState('split');
  const [addressBook, setAddressBook] = useState(() => getStoredAddresses());

  useEffect(() => {
    if (!isAddressPickerOpen) return;
    let active = true;
    syncAddressBookFromApi().then((rows) => {
      if (active && Array.isArray(rows)) setAddressBook(rows);
    });
    return () => {
      active = false;
    };
  }, [isAddressPickerOpen]);

  const [isSplitModalOpen, setIsSplitModalOpen] = useState(false);
  const [extraAddresses, setExtraAddresses] = useState(() => {
    const rawItems = order?.items || [];
    const hasSplits = rawItems.some((item) => item.splits && item.splits.length > 0);
    if (hasSplits) return [];
    const hasExplicitCheckoutAddress = !order?.aturSebelumKirim && Boolean(order?.addressId || order?.addressObject);
    if (hasExplicitCheckoutAddress && primaryAddress) {
      const courierObj = order?.courier
        ? { id: order.courier.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: order.courier }
        : null;
      return [{ ...primaryAddress, courier: courierObj }];
    }
    return [];
  });
  const [courierTargetAddress, setCourierTargetAddress] = useState(null);
  const [courierChoice, setCourierChoice] = useState('');

  const persistItems = async (nextItems, { allowSplitOnly = false } = {}) => {
    if (isClosedPO && !allowSplitOnly) {
      const msg = 'Batch PO sudah ditutup — item pesanan tidak dapat diubah lagi.';
      setNotification(msg);
      setTimeout(() => setNotification(''), 3500);
      throw new Error(msg);
    }
    const prevItems = items;
    setItems(nextItems);
    if (!onUpdateOrder) return true;
    try {
      await onUpdateOrder({ items: nextItems, invoice: orderInvoice || order?.orderNo || order?.id });
      return true;
    } catch (err) {
      setItems(prevItems);
      setNotification(err?.message || 'Gagal menyimpan perubahan ke server.');
      setTimeout(() => setNotification(''), 4000);
      throw err;
    }
  };

  const openAllocationFor = (address) => {
    setAllocationAddress(address);
    setIsSplitModalOpen(true);
  };

  const handleSaveSenderIdentity = () => {
    if (!senderIdentity.name.trim()) return;
    const nextName = senderIdentity.name.trim();
    const nextPhone = senderIdentity.phone.trim();
    const nextNotes = senderIdentity.notes.trim();
    const courierObj = selectedCourier
      ? { id: selectedCourier.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: selectedCourier }
      : null;

    const nextItems = items.map((item) => {
      const existingSplits = Array.isArray(item.splits) ? item.splits : [];
      if (existingSplits.length > 0) {
        return {
          ...item,
          splits: existingSplits.map((s) => ({
            ...s,
            senderName: nextName,
            senderPhone: nextPhone || s.senderPhone,
            senderNotes: nextNotes
          }))
        };
      }
      if (primaryAddress) {
        const qty = Number(item.qty) || 1;
        return {
          ...item,
          splits: [
            {
              id: Date.now() + Math.floor(Math.random() * 1000),
              address: primaryAddress,
              qty,
              weight: qty * (Number(item.unitWeight) || 300),
              senderName: nextName,
              senderPhone: nextPhone,
              senderNotes: nextNotes,
              courier: courierObj
            }
          ]
        };
      }
      return item;
    });

    setItems(nextItems);
    onUpdateOrder?.({
      senderName: nextName,
      senderPhone: nextPhone,
      senderNotes: nextNotes,
      items: nextItems,
      invoice: orderInvoice || order?.orderNo || order?.id
    });
    setIsEditingSender(false);
    setNotification('Identitas pengirim pada label dropship diperbarui.');
    setTimeout(() => setNotification(''), 3500);
  };

  const handleSaveAllocations = (allocations, senderInfo = {}) => {
    if (!allocationAddress) return;
    const hasCustomName = senderInfo && Object.prototype.hasOwnProperty.call(senderInfo, 'senderName');
    const hasCustomPhone = senderInfo && Object.prototype.hasOwnProperty.call(senderInfo, 'senderPhone');
    const addrMatchKey = (a) => String(a?.id ?? a?.recipient ?? a?.name ?? '');
    const targetId = addrMatchKey(allocationAddress);
    const nextItems = items.map((item) => {
      const alloc = allocations.find((a) => String(a.itemId) === String(item.id));
      if (!alloc) return item;
      const existing = (item.splits || []).filter(
        (s) => addrMatchKey(s.address) === targetId
      );
      const others = (item.splits || []).filter(
        (s) => addrMatchKey(s.address) !== targetId
      );
      const allocatedElsewhere = others.reduce((sum, s) => sum + (Number(s.qty) || 0), 0);
      const maxAllowed = Math.max(0, (Number(item.qty) || 1) - allocatedElsewhere);
      const parsedQty = parseInt(alloc.qty, 10);
      const qty = Math.max(0, Math.min(maxAllowed, Number.isNaN(parsedQty) ? 0 : parsedQty));
      if (qty === 0) return { ...item, splits: others };
      const base = existing[0] || {};
      const addressCourier =
        base.courier ||
        extraAddresses.find((a) => addrMatchKey(a) === targetId)?.courier ||
        null;
      const resolvedSenderName = hasCustomName
        ? (senderInfo.senderName || base.senderName || senderIdentity.name)
        : (base.senderName || senderIdentity.name);
      const resolvedSenderPhone = hasCustomPhone
        ? (senderInfo.senderPhone || base.senderPhone || senderIdentity.phone)
        : (base.senderPhone || senderIdentity.phone);
      const split = {
        id: base.id || Date.now() + Math.floor(Math.random() * 1000),
        address: allocationAddress,
        qty,
        weight: qty * (Number(item.unitWeight) || 300),
        senderName: resolvedSenderName,
        senderPhone: resolvedSenderPhone,
        senderNotes: base.senderNotes || senderIdentity.notes,
        courier: addressCourier
      };
      return { ...item, splits: [...others, split] };
    });
    persistItems(nextItems, { allowSplitOnly: true });
    setNotification('Alokasi produk ke alamat berhasil disimpan.');
    setTimeout(() => setNotification(''), 3500);
  };

  const addressGroups = useMemo(() => {
    const groups = new Map();
    items.forEach((item) => {
      (item.splits || []).forEach((split) => {
        const key = String(split.address?.id ?? split.address?.recipient ?? split.id);
        if (!groups.has(key)) {
          groups.set(key, {
            key,
            address: split.address,
            rows: [],
            courier: null,
            resi: '',
            ongkir: 0,
            weight: 0,
            shippingNote: '',
            senderName: '',
            senderPhone: ''
          });
        }
        const group = groups.get(key);
        group.rows.push({ item, split });
        if (split.courier) group.courier = split.courier;
        if (split.resi) group.resi = split.resi;
        const spOngkir = Number(split.ongkir ?? split.shipping_cost) || 0;
        if (spOngkir > 0) group.ongkir = spOngkir;
        const spWeight = Number(split.weight ?? split.weight_kg) || 0;
        if (spWeight > 0) group.weight = spWeight;
        if (split.shipping_note || split.shippingNote) {
          group.shippingNote = split.shipping_note || split.shippingNote;
        }
        if (split.senderName || split.sender_name) {
          group.senderName = split.senderName || split.sender_name;
        }
        if (split.senderPhone || split.sender_phone) {
          group.senderPhone = split.senderPhone || split.sender_phone;
        }
      });
    });
    extraAddresses.forEach((address) => {
      const key = String(address?.id ?? address?.recipient ?? address?.name ?? '');
      if (!groups.has(key)) {
        groups.set(key, { key, address, rows: [], courier: address.courier || null });
      } else if (!groups.get(key).courier && address.courier) {
        groups.get(key).courier = address.courier;
      }
    });
    return [...groups.values()];
  }, [items, extraAddresses]);

  // Penamaan termin untuk tampilan mitra: 2x => DP & Pelunasan + Ongkir,
  // 3x => DP 1, DP 2 & Pelunasan (porsi % tetap dari admin). Ongkir dibayar terpisah di bagian Metode Pengiriman.
  const stageDisplayName = (stg, idx, total) => {
    const isLast = idx === total - 1 || String(stg?.type || '').includes('pelunasan');
    if (isLast) return 'Pelunasan';
    if (total <= 2) return 'DP';
    return `DP ${idx + 1}`;
  };

  const handlePickAddress = (address) => {
    setExtraAddresses((prev) =>
      prev.some((a) => String(a.id) === String(address.id)) ? prev : [...prev, address]
    );
    setIsAddressPickerOpen(false);
    openAllocationFor(address);
  };

  const handleRemoveAddress = (address) => {
    const targetId = String(address?.id ?? address?.recipient ?? address?.name ?? '');
    setExtraAddresses((prev) =>
      prev.filter((a) => String(a?.id ?? a?.recipient ?? a?.name ?? '') !== targetId)
    );
    const nextItems = items.map((item) => ({
      ...item,
      splits: (item.splits || []).filter((sp) => String(sp.address?.id ?? sp.address?.recipient ?? sp.address?.name ?? '') !== targetId)
    }));
    persistItems(nextItems, { allowSplitOnly: true });
    setNotification('Alamat berhasil dihapus.');
    setTimeout(() => setNotification(''), 3000);
  };

  const openCourierFor = (address, currentCourier) => {
    setCourierTargetAddress(address);
    setCourierChoice(currentCourier?.name || availableCouriers[0] || 'JNE Trucking (JTR)');
  };

  const handleSaveAddressCourier = () => {
    if (!courierTargetAddress || !courierChoice) return;
    const targetId = String(courierTargetAddress.id ?? courierTargetAddress.recipient ?? courierTargetAddress.name ?? '');
    const courierObj = {
      id: courierChoice.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
      name: courierChoice
    };
    const nextItems = items.map((item) => ({
      ...item,
      splits: (item.splits || []).map((split) =>
        String(split.address?.id ?? split.address?.recipient ?? split.address?.name ?? '') === targetId ? { ...split, courier: courierObj } : split
      )
    }));
    setExtraAddresses((prev) =>
      prev.some((a) => String(a?.id ?? a?.recipient ?? a?.name ?? '') === targetId)
        ? prev.map((a) => (String(a?.id ?? a?.recipient ?? a?.name ?? '') === targetId ? { ...a, courier: courierObj } : a))
        : [...prev, { ...courierTargetAddress, courier: courierObj }]
    );
    persistItems(nextItems, { allowSplitOnly: true });
    setNotification(
      `Jasa kirim untuk alamat ${courierTargetAddress.recipient || courierTargetAddress.name} disimpan: ${courierChoice}.`
    );
    setTimeout(() => setNotification(''), 3500);
    setCourierTargetAddress(null);
  };

  const handleRemoveSingleSplit = (itemId, splitId) => {
    const nextItems = items.map((item) => {
      if (item.id !== itemId) return item;
      return {
        ...item,
        splits: (item.splits || []).filter((sp) => sp.id !== splitId)
      };
    });
    persistItems(nextItems, { allowSplitOnly: true });
    setNotification('Alamat split berhasil dihapus.');
    setTimeout(() => setNotification(''), 3000);
  };

  // Proof Upload Modal States (Exact match to Info Pembayaran mockup)
  const [isUploadProofOpen, setIsUploadProofOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('deposit');
  const [proofTitle, setProofTitle] = useState('');
  const [proofAmount, setProofAmount] = useState('156000');
  const [proofBank, setProofBank] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [proofImage, setProofImage] = useState(null);
  const [proofFileObj, setProofFileObj] = useState(null);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [proofFileName, setProofFileName] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [notification, setNotification] = useState('');
  const [previewProof, setPreviewProof] = useState(null);
  const proofFileRef = useRef(null);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  // Termin aktif yang sedang diunggah buktinya (id installment + type dari invoice).
  const [proofStage, setProofStage] = useState(null);

  // Helper untuk membaca bukti dan status pembayaran dari objek order
  const buildPaymentsFromOrder = (ord) => {
    const map = {};
    if (!ord) return map;
    const isRejectedStr = (s) => {
      const lower = String(s || '').toLowerCase();
      return lower.includes('tolak') || lower.includes('reject');
    };

    // Check DP
    const dpExplicitlyUnpaid = ord.dpStatus === 'Belum' || isRejectedStr(ord.dpStatus);
    const isDpAcc =
      !dpExplicitlyUnpaid &&
      (ord.dpStatus === 'ACC' ||
        ord.dpStatus === 'acc' ||
        ord.dpStatus === 'Lunas' ||
        ord.dpStatus === 'lunas' ||
        ord.status === 'Produksi' ||
        ord.status === 'Siap Kirim' ||
        ord.status === 'Selesai' ||
        (typeof ord.paymentStatus === 'string' &&
          /\blunas\b/i.test(ord.paymentStatus) &&
          !/belum|menunggu/i.test(ord.paymentStatus)));
    const isDpRejected = !isDpAcc && isRejectedStr(ord.dpStatus);
    const isDpMenunggu =
      !isDpAcc &&
      !isDpRejected &&
      (ord.dpStatus === 'Menunggu Verifikasi' ||
        ord.dpStatus === 'Menunggu Validasi' ||
        ord.dpStatus === 'menunggu');
    const hasDpProof = Boolean(ord.dpProof);

    if (isDpRejected) {
      map.dp = {
        title: 'DP',
        nominal: Number(ord.dpNominal) || 0,
        bank: ord.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: 'Ditolak',
        image: '',
        date: ord.dpSubmittedAt || ord.date || '',
        note: ord.dpNote || ''
      };
    } else if (hasDpProof || isDpAcc || isDpMenunggu) {
      map.dp = {
        title: 'DP',
        nominal: Number(ord.dpNominal) || 0,
        bank: ord.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: isDpAcc ? 'Lunas' : 'Menunggu Validasi',
        image: ord.dpProof || '',
        date: ord.dpSubmittedAt || ord.date || '',
        note: ord.dpNote || ''
      };
    }

    // Check DP 2 / Cicilan
    if (ord.hasDp2 || Number(ord.dp2Nominal) > 0) {
      const dp2ExplicitlyUnpaid = ord.dp2Status === 'Belum' || isRejectedStr(ord.dp2Status);
      const isDp2Acc =
        !dp2ExplicitlyUnpaid &&
        (ord.dp2Status === 'ACC' ||
          ord.dp2Status === 'acc' ||
          ord.dp2Status === 'Lunas' ||
          ord.dp2Status === 'lunas' ||
          ord.status === 'Selesai');
      const isDp2Rejected = !isDp2Acc && isRejectedStr(ord.dp2Status);
      const isDp2Menunggu =
        !isDp2Acc &&
        !isDp2Rejected &&
        (ord.dp2Status === 'Menunggu Verifikasi' ||
          ord.dp2Status === 'Menunggu Validasi' ||
          ord.dp2Status === 'menunggu');
      const hasDp2Proof = Boolean(ord.dp2Proof);
      if (isDp2Rejected) {
        map.cicilan_1 = {
          title: 'DP 2',
          nominal: Number(ord.dp2Nominal) || 0,
          bank: ord.dp2Bank || 'BCA (PT Afathar Niaga Indonesia)',
          status: 'Ditolak',
          image: '',
          date: ord.dp2SubmittedAt || ord.date || '',
          note: ord.dp2Note || ''
        };
      } else if (hasDp2Proof || isDp2Acc || isDp2Menunggu) {
        map.cicilan_1 = {
          title: 'DP 2',
          nominal: Number(ord.dp2Nominal) || 0,
          bank: ord.dp2Bank || 'BCA (PT Afathar Niaga Indonesia)',
          status: isDp2Acc ? 'Lunas' : 'Menunggu Validasi',
          image: ord.dp2Proof || '',
          date: ord.dp2SubmittedAt || ord.date || '',
          note: ord.dp2Note || ''
        };
      }
    }

    // Check Pelunasan
    const pelExplicitlyUnpaid = ord.pelunasanStatus === 'Belum' || isRejectedStr(ord.pelunasanStatus);
    const isPelunasanAcc =
      !pelExplicitlyUnpaid &&
      (ord.pelunasanStatus === 'ACC' ||
        ord.pelunasanStatus === 'acc' ||
        ord.pelunasanStatus === 'Lunas' ||
        ord.pelunasanStatus === 'lunas' ||
        ord.status === 'Selesai');
    const isPelunasanRejected = !isPelunasanAcc && isRejectedStr(ord.pelunasanStatus);
    const isPelunasanMenunggu =
      !isPelunasanAcc &&
      !isPelunasanRejected &&
      (ord.pelunasanStatus === 'Menunggu Verifikasi' ||
        ord.pelunasanStatus === 'Menunggu Validasi' ||
        ord.pelunasanStatus === 'menunggu');
    const hasPelunasanProof = Boolean(ord.pelunasanProof);

    if (isPelunasanRejected) {
      map.pelunasan = {
        title: 'Pelunasan',
        nominal: Number(ord.pelunasanNominal) || 0,
        bank: ord.pelunasanBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: 'Ditolak',
        image: '',
        date: ord.pelunasanSubmittedAt || ord.date || '',
        note: ord.pelunasanNote || ''
      };
    } else if (hasPelunasanProof || isPelunasanAcc || isPelunasanMenunggu) {
      map.pelunasan = {
        title: 'Pelunasan',
        nominal: Number(ord.pelunasanNominal) || 0,
        bank: ord.pelunasanBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: isPelunasanAcc ? 'Lunas' : 'Menunggu Validasi',
        image: ord.pelunasanProof || '',
        date: ord.pelunasanSubmittedAt || ord.date || '',
        note: ord.pelunasanNote || ''
      };
    }

    // Check Ongkir
    const isOngkirAcc =
      ord.ongkirStatus === 'ACC' ||
      ord.ongkirStatus === 'acc' ||
      ord.ongkirStatus === 'Lunas' ||
      ord.ongkirStatus === 'lunas' ||
      ord.ongkirStatus === 'disetujui';
    const isOngkirRejected = !isOngkirAcc && isRejectedStr(ord.ongkirStatus);
    const isOngkirMenunggu =
      !isOngkirAcc &&
      !isOngkirRejected &&
      (ord.ongkirStatus === 'Menunggu Verifikasi' ||
        ord.ongkirStatus === 'menunggu_verifikasi' ||
        ord.ongkirStatus === 'Menunggu Validasi');
    if (isOngkirRejected) {
      map.ongkir = {
        title: 'Ongkos Kirim',
        nominal: Number(ord.ongkir) || 0,
        bank: ord.ongkirBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: 'Ditolak',
        image: '',
        date: ord.ongkirSubmittedAt || ord.date || '',
        note: ord.ongkirNote || ''
      };
    } else if (ord.ongkirProof || isOngkirAcc || isOngkirMenunggu) {
      map.ongkir = {
        title: 'Ongkos Kirim',
        nominal: Number(ord.ongkir) || 0,
        bank: ord.ongkirBank || 'BCA (PT Afathar Niaga Indonesia)',
        status: isOngkirAcc ? 'Lunas' : 'Menunggu Validasi',
        image: ord.ongkirProof || '',
        date: ord.ongkirSubmittedAt || ord.date || '',
        note: ord.ongkirNote || ''
      };
    }

    if (Array.isArray(ord.paymentStages)) {
      ord.paymentStages.forEach((stg, i) => {
        const key = stg.type || `stage_${i + 1}`;
        const isLunas = stg.status === 'Lunas' || stg.status === 'ACC' || stg.status === 'disetujui';
        const isRej = !isLunas && isRejectedStr(stg.status);
        const isMenunggu = !isLunas && !isRej && (stg.status === 'Menunggu Verifikasi' || stg.status === 'Menunggu Validasi');
        const proof = stg.proof || stg.payment?.image || '';
        if (isRej) {
          map[key] = {
            title: stageDisplayName(stg, i, ord.paymentStages.length),
            nominal: Number(stg.amount) || 0,
            bank: stg.payment?.bank || ord.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
            status: 'Ditolak',
            image: '',
            date: stg.payment?.date || ord.date || '',
            note: stg.payment?.rejectionReason || stg.payment?.note || ''
          };
        } else if (proof || isLunas || isMenunggu) {
          map[key] = {
            title: stageDisplayName(stg, i, ord.paymentStages.length),
            nominal: Number(stg.amount) || 0,
            bank: stg.payment?.bank || ord.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
            status: isLunas ? 'Lunas' : 'Menunggu Validasi',
            image: proof,
            date: stg.payment?.date || ord.date || '',
            note: stg.payment?.note || ''
          };
        }
      });
    }

    return map;
  };

  // Status pembayaran termin lokal (DP, Pelunasan, Ongkir)
  const [localPayments, setLocalPayments] = useState(() => buildPaymentsFromOrder(order));

  // Sinkronkan status pembayaran & bukti saat props order diupdate dari parent/Admin
  useEffect(() => {
    setLocalPayments(buildPaymentsFromOrder(order));
  }, [
    order?.dpStatus,
    order?.dpProof,
    order?.dpNote,
    order?.dp2Status,
    order?.dp2Proof,
    order?.dp2Note,
    order?.pelunasanStatus,
    order?.pelunasanProof,
    order?.pelunasanNote,
    order?.ongkirStatus,
    order?.ongkirProof,
    order?.ongkirNote,
    order?.status,
    order?.orderNo,
    order?.id
  ]);

  // Sinkronkan daftar produk saat Admin Finance mengubah invoice
  useEffect(() => {
    if (order?.items && order.items.length) setItems(order.items);
  }, [order?.items]);

  // Calculations (Ongkir is NOT a number, only product total is billed upfront)
  const totalItemsPrice = items.reduce((sum, item) => sum + item.subtotal, 0);
  const primaryTitle = String(items[0]?.title || order?.title || 'Pesanan PO').toUpperCase();
  const isMultiItem = items.length > 1;
  const summaryTitle = isMultiItem ? `Pesanan (${items.length} Varian)` : primaryTitle;
  const totalQty = items.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  const dpNominal = Number(order?.dpNominal) || Math.round(totalItemsPrice * (dpPercentFor(order) / 100));
  const dpPct = Number(order?.dpPct) || dpPercentFor(order);
  const pelunasanNominal = Math.max(0, totalItemsPrice - dpNominal);
  const pelunasanPct = Math.max(0, 100 - dpPct);
  const buyerName = String(order?.mitraName || currentUser?.name || 'Mitra').split(' (')[0];
  const buyerAddress =
    order?.address || order?.alamat || '-';

  const billingName =
    primaryAddress?.recipient ||
    primaryAddress?.name ||
    order?.mitraName ||
    currentUser?.name ||
    'Mitra Afatharshop';

  const billingPhone =
    primaryAddress?.phone ||
    order?.mitraPhone ||
    order?.phone ||
    currentUser?.phone ||
    '';

  const billingEmail =
    primaryAddress?.email ||
    order?.mitraEmail ||
    order?.email ||
    currentUser?.email ||
    '';

  const billingLevel =
    order?.mitraLevel ||
    order?.level ||
    currentUser?.level ||
    currentUser?.role ||
    '';

  const billingFullAddress = useMemo(() => {
    if (primaryAddress && typeof primaryAddress === 'object') {
      const full = formatFullAddress(primaryAddress);
      if (full) return full;
      if (primaryAddress.address) {
        return [primaryAddress.address, primaryAddress.city, primaryAddress.province]
          .filter(Boolean)
          .join(', ');
      }
    }
    if (typeof primaryAddress === 'string' && primaryAddress.trim()) {
      return primaryAddress.trim();
    }
    if (order?.address && typeof order.address === 'string' && order.address.trim()) {
      return order.address.trim();
    }
    if (order?.alamat && typeof order.alamat === 'string' && order.alamat.trim()) {
      return order.alamat.trim();
    }
    if (currentUser?.address) {
      return [currentUser.address, currentUser.city, currentUser.province]
        .filter(Boolean)
        .join(', ');
    }
    return 'Alamat penagihan belum diatur';
  }, [primaryAddress, order?.address, order?.alamat, currentUser]);
  const dpDue =
    formatDateIndo(order?.dpDueDate) !== '-'
      ? formatDateIndo(order?.dpDueDate)
      : (order?.closeDate && order.closeDate !== '-' ? formatDateIndo(order.closeDate) : '27 Oktober 2026');
  const pelunasanDue =
    formatDateIndo(order?.pelunasanDueDate) !== '-'
      ? formatDateIndo(order?.pelunasanDueDate)
      : (items[0]?.dueDate && formatDateIndo(items[0]?.dueDate) !== '-' ? formatDateIndo(items[0]?.dueDate) : '10 Januari 2027');

  // Sinkronisasi status ACC DP dan Pelunasan untuk alur PO 6 Tahap
  const isDpAcc =
    order?.dpStatus === 'ACC' ||
    order?.dpStatus === 'acc' ||
    order?.dpStatus === 'Lunas' ||
    order?.dpStatus === 'lunas' ||
    ((order?.dpStatus !== 'Belum' &&
      !String(order?.dpStatus || '').toLowerCase().includes('tolak')) &&
      (order?.status === 'Produksi' ||
        order?.status === 'Dalam Produksi' ||
        order?.status === 'Siap Kirim' ||
        order?.status === 'Selesai')) ||
    localPayments?.dp?.status === 'Lunas';

  const prodStatLower = String(order?.productionStatus || '').toLowerCase();
  const isExplicitProdPending = prodStatLower === 'antrian' || prodStatLower === 'produksi';
  const isReady = isExplicitProdPending
    ? false
    : (
      prodStatLower === 'ready' ||
      Boolean(order?.readyAt) ||
      String(order?.status || '').toLowerCase().includes('ready') ||
      String(order?.status || '').toLowerCase().includes('alamat') ||
      String(order?.status || '').toLowerCase().includes('ongkir') ||
      String(order?.status || '').toLowerCase().includes('pelunasan') ||
      String(order?.status || '').toLowerCase().includes('siap') ||
      String(order?.status || '').toLowerCase().includes('kirim') ||
      String(order?.status || '').toLowerCase().includes('selesai')
    );

  const ongkirAmount = Number(order?.ongkir) || 0;
  const hasOngkir = ongkirAmount > 0;

  const [localConfirmed, setLocalConfirmed] = useState(false);
  const isAddressConfirmed =
    localConfirmed ||
    Boolean(order?.addressConfirmed || order?.addressSubmitted) ||
    hasOngkir ||
    (!isExplicitProdPending && (
      String(order?.status || '').toLowerCase().includes('ongkir') ||
      String(order?.status || '').toLowerCase().includes('pelunasan') ||
      String(order?.status || '').toLowerCase().includes('siap') ||
      String(order?.status || '').toLowerCase().includes('kirim') ||
      String(order?.status || '').toLowerCase().includes('selesai')
    ));

  const totalPelunasanWithOngkir = pelunasanNominal + ongkirAmount;

  // Alamat & alokasi barang dropship terkunci permanen setelah mitra
  // konfirmasi/kirim, sampai Admin menginput ongkir (guard 423 di backend).
  const canManageAddress = !isAddressConfirmed && !hasOngkir;

  const isPelunasanAcc =
    order?.pelunasanStatus === 'ACC' ||
    order?.pelunasanStatus === 'acc' ||
    order?.pelunasanStatus === 'Lunas' ||
    order?.pelunasanStatus === 'lunas' ||
    (order?.pelunasanStatus !== 'Belum' &&
      !String(order?.pelunasanStatus || '').toLowerCase().includes('tolak') &&
      order?.status === 'Selesai') ||
    localPayments?.pelunasan?.status === 'Lunas';

  const isOngkirLunas =
    order?.ongkirStatus === 'ACC' ||
    order?.ongkirStatus === 'acc' ||
    order?.ongkirStatus === 'Lunas' ||
    order?.ongkirStatus === 'lunas' ||
    order?.ongkirStatus === 'disetujui' ||
    localPayments?.ongkir?.status === 'Lunas' ||
    localPayments?.ongkir?.status === 'disetujui';

  const hasOngkirProof = Boolean(
    order?.ongkirProof ||
    localPayments?.ongkir?.image ||
    localPayments?.ongkir?.proof
  );

  const isOngkirRejected =
    !isOngkirLunas &&
    (String(order?.ongkirStatus || '').toLowerCase().includes('tolak') ||
     String(order?.ongkirStatus || '').toLowerCase().includes('reject') ||
     localPayments?.ongkir?.status === 'Ditolak');

  const isOngkirWaiting =
    !isOngkirLunas &&
    !isOngkirRejected &&
    (order?.ongkirStatus === 'Menunggu Verifikasi' ||
     order?.ongkirStatus === 'menunggu_verifikasi' ||
     localPayments?.ongkir?.status === 'Menunggu Validasi' ||
     hasOngkirProof);

  const [isSubmittingAddress, setIsSubmittingAddress] = useState(false);

  const handleUsePrimaryAddress = () => {
    if (!primaryAddress) return;
    const courierObj = selectedCourier
      ? { id: selectedCourier.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: selectedCourier }
      : (order?.courier ? { id: order.courier.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: order.courier } : null);

    setExtraAddresses((prev) =>
      prev.some((a) => String(a.id) === String(primaryAddress.id))
        ? prev
        : [...prev, { ...primaryAddress, courier: courierObj }]
    );

    const nextItems = items.map((item) => {
      const qty = Number(item.qty) || 1;
      const split = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        address: primaryAddress,
        qty,
        weight: qty * (Number(item.unitWeight) || 300),
        senderName: senderIdentity.name,
        senderPhone: senderIdentity.phone,
        senderNotes: senderIdentity.notes,
        courier: courierObj
      };
      return { ...item, splits: [split] };
    });
    persistItems(nextItems, { allowSplitOnly: true });
    setNotification(`Semua produk dialokasikan ke alamat ${primaryAddress.recipient || primaryAddress.name}.`);
    setTimeout(() => setNotification(''), 3500);
  };

  const handleConfirmAddressSubmit = async () => {
    const needsExplicitAddress = (order?.aturSebelumKirim || !order?.addressId) && addressGroups.length === 0;
    if (needsExplicitAddress) {
      setNotification('Alamat pengiriman belum diisi. Silakan pilih alamat atau tambah alamat penerima terlebih dahulu.');
      setTimeout(() => setNotification(''), 4000);
      return;
    }
    setIsSubmittingAddress(true);
    setLocalConfirmed(true);
    const primaryAddr =
      (addressGroups.length > 0 ? addressGroups[0]?.address : null) ||
      (!order?.aturSebelumKirim ? primaryAddress : null) ||
      order?.address ||
      buyerAddress;
    const rawAddrId = primaryAddr?.id ?? order?.addressId ?? null;
    const numericAddressId = /^\d+$/.test(String(rawAddrId ?? '').trim()) ? Number(rawAddrId) : null;
    const courier = selectedCourier || addressGroups[0]?.courier?.name || order?.courier || 'JNE Trucking (JTR)';
    const courierObj = courier
      ? { id: courier.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), name: courier }
      : null;

    const syncedItems = (items || []).map((it) => {
      const existingSplits = Array.isArray(it.splits) ? it.splits : [];
      if (existingSplits.length > 0) {
        return {
          ...it,
          splits: existingSplits.map((sp) => ({
            ...sp,
            courier: sp.courier?.name ? sp.courier : courierObj
          }))
        };
      }
      if (primaryAddr && typeof primaryAddr === 'object') {
        const qty = Number(it.qty) || 1;
        return {
          ...it,
          splits: [
            {
              id: Date.now() + Math.floor(Math.random() * 1000),
              address: primaryAddr,
              qty,
              weight: qty * (Number(it.unitWeight) || 300),
              senderName: senderIdentity.name,
              senderPhone: senderIdentity.phone,
              senderNotes: senderIdentity.notes,
              courier: courierObj
            }
          ]
        };
      }
      return it;
    });
    const hasSplitsToPersist = syncedItems.some((it) => Array.isArray(it.splits) && it.splits.length > 0);
    setItems(syncedItems);

    const patch = {
      addressConfirmed: true,
      addressSubmitted: true,
      addressSubmittedAt: new Date().toISOString().slice(0, 10),
      status: 'Menunggu Input Ongkir',
      ekspedisi: courier,
      courier_name: courier,
      address: typeof primaryAddr === 'object' ? (primaryAddr.address || formatFullAddress(primaryAddr)) : primaryAddr,
      ...(numericAddressId ? { addressId: numericAddressId } : {}),
      items: syncedItems,
      _skipServerSync: true
    };

    if (onUpdateOrder) {
      onUpdateOrder(order?.invoice || order?.orderNo || order?.id, patch);
    }

    try {
      const orderId = order?.backendId || order?.id || order?.orderNo || order?.invoice;
      if (tokenStore.get() && orderId) {
        if (hasSplitsToPersist) {
          await api.updateOrder(orderId, {
            ...(numericAddressId ? { address_id: numericAddressId } : {}),
            courier_name: courier,
            notes: order?.note || '',
            is_split_address: true,
            items: syncedItems.map((it) => ({
              product_variant_id: it.variantId || it.product_variant_id || null,
              product_id: it.productId || it.product_id || null,
              model: it.variation || it.model || null,
              variation: it.variation || it.model || null,
              size: it.size || null,
              color: it.color || null,
              quantity: Math.max(1, Number(it.qty) || 1),
              unit_price: Number(it.price) || 0,
              fee: Number(it.fee) || 0,
              discount_nominal: Number(it.discountNominal) || 0,
              addon_nominal: Number(it.addonNominal ?? ((Number(it.addon) || 0) * Math.max(1, Number(it.qty) || 1))),
              subtotal:
                Number(it.subtotal) ||
                Math.max(
                  0,
                  (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1) -
                    (Number(it.discountNominal) || 0) +
                    Number(it.addonNominal ?? ((Number(it.addon) || 0) * Math.max(1, Number(it.qty) || 1)))
                ),
              address_id: it.addressId || it.address_id || numericAddressId || null,
              splits: Array.isArray(it.splits) ? it.splits : []
            }))
          });
        }
        const addrRes = await api.updateOrderAddress(orderId, {
          ...(numericAddressId ? { address_id: numericAddressId } : {}),
          courier_name: courier,
          notes: order?.note || '',
          is_split_address: hasSplitsToPersist
        });
        if (addrRes?.data && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('afathar:refresh-mitra'));
        }
      }
      setNotification('Alamat pengiriman berhasil dikonfirmasi. Diteruskan ke Admin untuk penimbangan ongkir.');
    } catch (err) {
      if (err?.status === 423) {
        setLocalConfirmed(false);
        setNotification(
          err?.message ||
            'Alamat pengiriman sudah terkunci. Menunggu Admin menginput ongkos kirim.'
        );
      } else {
        console.warn('Konfirmasi alamat ke backend tertunda:', err);
        setNotification('Alamat berhasil disimpan. Menunggu Admin Finance menginput ongkos kirim.');
      }
    } finally {
      setIsSubmittingAddress(false);
      setTimeout(() => setNotification(''), 4000);
    }
  };

  const handleSaveNewAddress = async (savedAddr) => {
    try {
      const isFirst = addressBook.length === 0;
      const newAddress = {
        ...savedAddr,
        id: savedAddr.id || Date.now(),
        isDefault: isFirst,
        isPrimary: isFirst
      };
      const updatedBook = await pushAddressBookItem(savedAddr);
      if (Array.isArray(updatedBook)) {
        setAddressBook(updatedBook);
      } else {
        setAddressBook((prev) => [newAddress, ...prev]);
      }
      setIsNewAddressModalOpen(false);
      
      if (pickingAddressFor === 'primary') {
        setPrimaryAddress(newAddress);
        setIsAddressPickerOpen(false);
      } else if (pickingAddressFor === 'split') {
        handlePickAddress(newAddress);
      }
      setNotification('Alamat baru berhasil ditambahkan.');
      setTimeout(() => setNotification(''), 3000);
    } catch (e) {
      console.error('Failed to save new address', e);
    }
  };

  const dpPaid = isDpAcc ? (Number(localPayments?.dp?.nominal) || dpNominal) : 0;
  const isDp2Acc =
    order?.dp2Status === 'ACC' ||
    order?.dp2Status === 'acc' ||
    order?.dp2Status === 'Lunas' ||
    order?.dp2Status === 'lunas' ||
    localPayments?.cicilan_1?.status === 'Lunas' ||
    (Array.isArray(order?.paymentStages) &&
      order.paymentStages.some((s) => String(s.type || '').startsWith('cicilan') && (s.status === 'ACC' || s.status === 'Lunas' || s.status === 'disetujui')));
  const dp2NominalVal = Number(order?.dp2Nominal) || Number(order?.paymentStages?.find((s) => String(s.type || '').startsWith('cicilan'))?.amount) || 0;
  const dp2Paid = isDp2Acc ? dp2NominalVal : 0;
  const pelunasanPaid = isPelunasanAcc ? (Number(localPayments?.pelunasan?.nominal) || pelunasanNominal) : 0;
  const ongkirPaid = isOngkirLunas ? (Number(localPayments?.ongkir?.nominal) || ongkirAmount) : 0;
  const nominalTerbayar = dpPaid + dp2Paid + pelunasanPaid + ongkirPaid;
  const sisaPembayaran = Math.max(0, (totalItemsPrice + ongkirAmount) - nominalTerbayar);
  const totalTagihanTahap =
    parseInt(proofAmount, 10) ||
    ((proofTitle || '').toLowerCase().includes('ongkir') ? ongkirAmount :
     (proofTitle || '').toLowerCase().includes('pelunasan') ? pelunasanNominal : dpNominal) ||
    sisaPembayaran;

  // Copy Rekening to clipboard handler
  const handleCopyRekening = (text, bankLabel) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopyFeedback(`Nomor Rekening ${bankLabel} (${text}) berhasil disalin!`);
      setTimeout(() => setCopyFeedback(''), 2500);
    }
  };

  // Add or Edit Product Handler
  const handleSaveProduct = async (newProduct) => {
    const fallbackProductId = dbId(items[0]?.productId) || dbId(order?.produkId) || dbId(order?.productId) || null;
    const enriched = {
      ...newProduct,
      productId: dbId(newProduct.productId) || fallbackProductId,
      variantId: dbId(newProduct.variantId) || items.find((i) => i.variant === newProduct.variant)?.variantId || null
    };
    const nextItems = editingItem
      ? items.map((item) => (String(item.id) === String(enriched.id) ? enriched : item))
      : [...items, enriched];
    await persistItems(nextItems);
    setNotification(
      editingItem
        ? `Produk "${enriched.variant}" berhasil diperbarui.`
        : `Produk "${enriched.variant}" berhasil ditambahkan ke pesanan PO.`
    );
    setTimeout(() => setNotification(''), 3500);
  };

  // Delete Product Handler
  const handleConfirmDelete = () => {
    if (deleteTargetItem) {
      persistItems(items.filter((item) => item.id !== deleteTargetItem.id));
      setNotification(`Produk berhasil dihapus dari pesanan.`);
      setDeleteTargetItem(null);
      setTimeout(() => setNotification(''), 3500);
    }
  };

  // Open Proof Upload Modal with auto-filled suggested amount
  const handleOpenProof = (title, defaultAmount, stage = null) => {
    setProofTitle(title);
    setProofAmount(defaultAmount.toString());
    setProofImage(null);
    setProofFileName('');
    setProofNote('');
    setProofBank(bankAccountsList[0]?.name || '');
    setPayMethod('deposit');
    setUploadSuccess(false);
    setProofStage(stage || null);
    setIsUploadProofOpen(true);
  };

  const handleProofImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setProofFileObj(file);
      setProofFileName(file.name);
      const reader = new FileReader();
      reader.onloadend = () => {
        setProofImage(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePayWithDepositSubmit = async () => {
    const amountToPay = parseInt(proofAmount || '0', 10) || totalTagihanTahap;
    if (userBalance < amountToPay) {
      alert(`Saldo deposit Anda (${userBalanceFormatted}) tidak mencukupi untuk tagihan ini (Rp ${Number(amountToPay || 0).toLocaleString('id-ID')}).`);
      return;
    }
    const orderNum = order?.orderNo || order?.invoice || orderInvoice || order?.id || 'PO-ORDER';
    const stageFromTitle = (t) => {
      const s = String(t || '').toLowerCase();
      if (s.includes('ongkir')) return 'ongkir';
      if (s.includes('dp 2') || s.includes('dp2') || s.includes('cicilan')) return 'cicilan';
      if (s.includes('dp')) return 'dp';
      return 'pelunasan';
    };
    const stageKey = proofStage?.type || stageFromTitle(proofTitle);
    const isDp = stageKey === 'dp';
    const isDp2 = stageKey.startsWith('cicilan') || stageKey === 'dp2';
    const isPelunasan = stageKey === 'pelunasan';
    const isOngkir = stageKey === 'ongkir' || proofStage?.isOngkir;
    const instId = isOngkir
      ? undefined
      : (proofStage?.id ??
        order?.installmentIds?.[stageKey] ??
        (isDp
          ? order?.dpInstallmentId
          : isDp2
          ? order?.dp2InstallmentId
          : isPelunasan
          ? order?.pelunasanInstallmentId
          : undefined));
    const todayDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

    // Potong saldo deposit di server terlebih dahulu agar saldo tidak double-spend
    let payRes = null;
    if (tokenStore.get()) {
      try {
        payRes = await api.my.payWithDeposit({
          order_number: order?.orderNo || order?.invoice || (order?.id ? String(order.id) : ''),
          invoice_number: order?.invoiceNumber || '',
          installment_id: instId || undefined,
          stage: stageKey,
          amount: amountToPay
        });
      } catch (err) {
        alert(`Pembayaran via deposit gagal diproses: ${err?.message || 'silakan coba lagi'}.`);
        return;
      }
    }

    const resData = payRes?.data || payRes || {};
    const depPaymentId = resData?.payment?.id ?? resData?.id ?? null;
    const nextBalance = resData?.deposit_balance ?? payRes?.deposit_balance ?? null;
    const serverOrder = resData?.order ?? payRes?.order ?? null;

    if (onPayWithDeposit) {
      onPayWithDeposit({
        orderNo: orderNum,
        billTitle: proofStage?.displayName || proofStage?.label || proofTitle || (isOngkir ? 'Ongkos Kirim' : isDp ? 'DP PO' : isPelunasan ? 'Pelunasan PO' : 'Cicilan PO'),
        amount: amountToPay,
        billType: stageKey,
        installmentId: instId,
        paymentId: depPaymentId,
        depositBalance: nextBalance,
        serverOrder
      });
    }

    setLocalPayments((prev) => ({
      ...prev,
      [stageKey]: {
        title: proofStage?.displayName || proofStage?.label || (isOngkir ? 'Ongkos Kirim' : isDp ? 'DP' : isPelunasan ? 'Pelunasan' : 'Cicilan'),
        nominal: amountToPay,
        bank: 'Saldo Deposit Mitra',
        status: 'Lunas',
        date: todayDate,
        note: 'Lunas via Saldo Deposit'
      }
    }));

    if (onUpdateOrder) {
      if (isOngkir) {
        onUpdateOrder({
          ongkirStatus: 'ACC',
          ongkirBank: 'Deposit',
          ongkirBankAccount: 'Saldo Deposit',
          ongkirNote: 'Lunas via Saldo Deposit',
          ongkirSubmittedNominal: amountToPay,
          ongkirSubmittedAt: todayDate,
          ongkirVerifiedAt: todayDate,
          ongkirPaidAt: todayDate,
          ongkirDate: todayDate,
          ongkirPaymentId: depPaymentId,
          isOngkirDeposit: true
        });
      } else if (isDp) {
        onUpdateOrder({
          dpStatus: 'ACC',
          dpBank: 'Deposit',
          dpBankAccount: 'Saldo Deposit',
          dpNote: 'Lunas via Saldo Deposit',
          dpSubmittedAt: todayDate,
          dpVerifiedAt: todayDate,
          dpPaidAt: todayDate,
          dpDate: todayDate,
          dpPaymentId: depPaymentId,
          isDpDeposit: true
        });
      } else if (isPelunasan) {
        onUpdateOrder({
          pelunasanStatus: 'ACC',
          pelunasanBank: 'Deposit',
          pelunasanBankAccount: 'Saldo Deposit',
          pelunasanNote: 'Lunas via Saldo Deposit',
          pelunasanSubmittedAt: todayDate,
          pelunasanVerifiedAt: todayDate,
          pelunasanPaidAt: todayDate,
          pelunasanDate: todayDate,
          pelunasanPaymentId: depPaymentId,
          isPelunasanDeposit: true
        });
      } else if (isDp2) {
        onUpdateOrder({
          dp2Status: 'ACC',
          dp2Bank: 'Deposit',
          dp2BankAccount: 'Saldo Deposit',
          dp2Note: 'Lunas via Saldo Deposit',
          dp2SubmittedAt: todayDate,
          dp2VerifiedAt: todayDate,
          dp2PaidAt: todayDate,
          dp2Date: todayDate,
          dp2PaymentId: depPaymentId,
          isDp2Deposit: true,
          stageProofPatch: {
            stageKey,
            status: 'Lunas',
            bank: 'Deposit',
            account: 'Saldo Deposit',
            date: todayDate,
            isDeposit: true
          }
        });
      } else {
        onUpdateOrder({
          stageProofPatch: {
            stageKey,
            status: 'Lunas',
            bank: 'Deposit',
            account: 'Saldo Deposit',
            date: todayDate,
            isDeposit: true
          }
        });
      }
    }

    setUploadSuccess(true);
  };

  const handleUploadProofSubmit = async (e) => {
    e.preventDefault();
    if (!proofImage && !proofFileObj) {
      alert('Harap pilih foto bukti transfer terlebih dahulu.');
      return;
    }
    if (!proofBank) {
      alert('Harap pilih rekening bank tujuan transfer.');
      return;
    }

    setIsUploadingProof(true);
    let finalProofUrl = proofImage;

    // Tentukan termin aktif: utamakan stage yang dibuka (punya id installment
    // dari invoice) agar bukti transfer tersambung ke cicilan yang benar,
    // termasuk termin menengah (cicilan) pada katalog 3x.
    const stageFromTitle = (t) => {
      const s = String(t || '').toLowerCase();
      if (s.includes('ongkir')) return 'ongkir';
      if (s.includes('dp 2') || s.includes('dp2') || s.includes('cicilan')) return 'cicilan';
      if (s.includes('dp')) return 'dp';
      return 'pelunasan';
    };
    const stageKey = proofStage?.type || stageFromTitle(proofTitle);
    const isDp = stageKey === 'dp';
    const isDp2 = stageKey.startsWith('cicilan') || stageKey === 'dp2';
    const isPelunasan = stageKey === 'pelunasan';
    const isOngkir = stageKey === 'ongkir' || proofStage?.isOngkir;
    const instId = isOngkir
      ? undefined
      : (proofStage?.id ??
        order?.installmentIds?.[stageKey] ??
        order?.installmentIds?.[`stage-${proofStage?.sequence}`] ??
        (isDp
          ? order?.dpInstallmentId
          : isDp2
          ? order?.dp2InstallmentId
          : isPelunasan
          ? order?.pelunasanInstallmentId
          : undefined));

    const selectedBankItem = bankAccountsList.find(
      (b) =>
        proofBank === b.name ||
        proofBank === `${b.bank} : ${b.accountNo} (a.n ${b.holder})` ||
        (b.bank && b.accountNo && String(proofBank || '').includes(b.bank) && String(proofBank || '').includes(b.accountNo))
    );
    let uploadedPaymentId = null;
    let serverOrder = null;

    // Unggah bukti transfer ke API backend jika token aktif
    if (proofFileObj && tokenStore.get()) {
      try {
        const uploadRes = await api.uploadFile(proofFileObj, 'proof');
        const serverPath = uploadRes?.data?.path || '';
        if (!serverPath) {
          throw new Error('Gagal mengunggah bukti transfer. Silakan coba lagi.');
        }
        finalProofUrl = mediaUrl(serverPath);

        const payRes = await api.my.uploadPayment({
          order_number: order?.orderNo || order?.invoice || (order?.id ? String(order.id) : ''),
          invoice_number: order?.invoiceNumber || '',
          installment_id: instId || undefined,
          stage: stageKey,
          amount: parseInt(proofAmount || '0', 10),
          bank_name: selectedBankItem?.bank || proofBank,
          account_number: selectedBankItem?.accountNo || '',
          note: proofNote || '',
          proof_url: serverPath
        });
        const payData = payRes?.data || payRes || {};
        uploadedPaymentId = payData?.payment?.id ?? payData?.id ?? null;
        serverOrder = payData?.order ?? payRes?.order ?? null;
      } catch (err) {
        setIsUploadingProof(false);
        alert(`Gagal mengirim bukti pembayaran: ${err?.message || 'Silakan coba lagi.'}`);
        return;
      }
    }

    if (onUploadPayment) {
      onUploadPayment({
        id: uploadedPaymentId ?? Date.now(),
        paymentId: uploadedPaymentId,
        orderNo: order?.orderNo || order?.invoice || (order?.id ? String(order.id) : '-'),
        mitraName: currentUser?.name || buyerName || 'Mitra',
        title: proofTitle || (isOngkir ? 'Ongkos Kirim' : 'Pembayaran Termin PO'),
        nominal: parseInt(proofAmount || '0', 10),
        bank: selectedBankItem?.bank || proofBank,
        bankAccount: selectedBankItem?.accountNo || '',
        note: proofNote,
        image: finalProofUrl,
        date: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
        status: 'Menunggu Validasi',
        installmentId: instId ?? null,
        stage: stageKey,
        serverOrder
      });
    }

    const key = isOngkir ? 'ongkir' : isDp ? 'dp' : isPelunasan ? 'pelunasan' : stageKey;
    const paymentEntry = {
      title: proofStage?.displayName || proofStage?.label || proofTitle || (isOngkir ? 'Ongkos Kirim' : isDp ? 'DP' : isPelunasan ? 'Pelunasan' : 'Cicilan'),
      nominal: parseInt(proofAmount || '0', 10),
      bank: proofBank,
      note: proofNote,
      image: finalProofUrl,
      date: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
      status: 'Menunggu Validasi'
    };

    setLocalPayments((prev) => ({
      ...prev,
      [key]: paymentEntry
    }));

    if (onUpdateOrder) {
      if (isOngkir) {
        onUpdateOrder({
          ongkirProof: finalProofUrl,
          ongkirStatus: 'Menunggu Verifikasi',
          ongkirBank: proofBank,
          ongkirNote: proofNote,
          ongkirSubmittedNominal: parseInt(proofAmount || '0', 10),
          ongkirSubmittedAt: new Date().toISOString().slice(0, 10)
        });
      } else if (isDp) {
        onUpdateOrder({
          dpProof: finalProofUrl,
          dpStatus: 'Menunggu Verifikasi',
          dpBank: proofBank,
          dpNote: proofNote,
          dpNominal: parseInt(proofAmount || '0', 10)
        });
      } else if (isPelunasan) {
        onUpdateOrder({
          pelunasanProof: finalProofUrl,
          pelunasanStatus: 'Menunggu Verifikasi',
          pelunasanBank: proofBank,
          pelunasanNote: proofNote,
          pelunasanNominal: parseInt(proofAmount || '0', 10)
        });
      } else if (isDp2) {
        onUpdateOrder({
          dp2Proof: finalProofUrl,
          dp2Status: 'Menunggu Verifikasi',
          dp2Bank: proofBank,
          dp2Note: proofNote,
          dp2Nominal: parseInt(proofAmount || '0', 10),
          stageProofPatch: { stageKey, image: finalProofUrl, status: 'Menunggu Verifikasi', bank: proofBank }
        });
      } else {
        // Termin cicilan menengah: patch rincian stage agar UI langsung
        // menandai "Menunggu Verifikasi" tanpa menunggu sinkronisasi server.
        onUpdateOrder({
          stageProofPatch: { stageKey, image: finalProofUrl, status: 'Menunggu Verifikasi', bank: proofBank }
        });
      }
    }

    setIsUploadingProof(false);
    setUploadSuccess(true);
    setTimeout(() => {
      setIsUploadProofOpen(false);
      setUploadSuccess(false);
      setNotification('Bukti pembayaran berhasil diunggah dan diteruskan ke Admin Finance.');
      setTimeout(() => setNotification(''), 4000);
    }, 2000);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* Top Navigation & Read-only PO Status (Regulated strictly by Admin) */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-stone-200/80 flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="text-xs font-bold text-[#6B1416] hover:underline flex items-center gap-1.5 cursor-pointer"
        >
          <span>&larr; Kembali ke Daftar Pesanan</span>
        </button>

        {/* Status Batch Pre-Order Badge (Regulated strictly by Admin) */}
        <div className="flex items-center gap-2 bg-stone-50 px-3.5 py-1.5 rounded-2xl border border-stone-200 text-xs">
          {order?.closeDate && order.closeDate !== '-' && (
            <span className="text-stone-600 font-semibold">
              Batas PO: {formatDateIndo(order.closeDate)}
            </span>
          )}
          <span className="text-stone-500 font-medium">Status Batch Pre-Order:</span>
          <span
            className={`px-3 py-1 rounded-xl font-bold text-[11px] inline-flex items-center gap-1.5 ${
              isClosedPO
                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isClosedPO ? 'bg-rose-600' : 'bg-emerald-600 animate-pulse'}`}></span>
            {isClosedPO ? 'Pre-Order Ditutup (Proses Pabrik)' : 'Pre-Order Aktif Terbuka'}
          </span>
        </div>
      </div>

      {notification && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-2xl flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckIcon className="w-4 h-4 text-emerald-600" />
            <span>{notification}</span>
          </div>
          <button onClick={() => setNotification('')} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <XIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top 2-Column Order Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/80 grid grid-cols-1 md:grid-cols-2 gap-8">
        
        {/* Left Col: Order Identifiers */}
        <div className="space-y-4">
          <div>
            <p className="text-[11px] text-stone-500 font-medium">Nomor pesanan:</p>
            <h3 className="text-base sm:text-lg font-mono font-bold text-stone-900 mt-0.5">
              {order?.orderNo || order?.invoice || (order?.id ? String(order.id) : '-')}
            </h3>
          </div>

          <div>
            <p className="text-[11px] text-stone-500 font-medium">Tanggal Pembelian</p>
            <p className="text-xs font-semibold text-stone-800 mt-0.5">
              {formatDateIndo(order?.date) !== '-' ? formatDateIndo(order?.date) : new Date().toLocaleDateString('id-ID')}
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsInvoiceModalOpen(true)}
              className="border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-bold text-xs px-4 py-2 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
            >
              <DocumentTextIcon className="w-3.5 h-3.5" />
              <span>Lihat Invoice</span>
            </button>
            <button
              onClick={() =>
                openInvoicePrintTab({
                  ...order,
                  items,
                  subtotal: totalItemsPrice,
                  total: (totalItemsPrice || 0) + (hasOngkir ? (Number(ongkirAmount) || 0) : 0),
                  dpNominal,
                  dpPct,
                  pelunasanNominal,
                  recipientName: buyerName,
                  recipientPhone: order?.phone || '',
                  recipientAddress: buyerAddress
                }, adminBankAccounts)
              }
              className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-xs px-4 py-2 rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
            >
              <PrinterIcon className="w-3.5 h-3.5" />
              <span>Cetak Invoice</span>
            </button>
          </div>
        </div>

        {/* Right Col: Stepper & Payment Stages */}
        <div className="space-y-4 text-xs text-stone-700">
          
          {/* Status Step 1 */}
          <div className="flex items-center gap-1.5 font-bold text-emerald-700">
            <span>Pesanan Dibuat</span>
            <CheckIcon className="w-4 h-4 text-emerald-600" />
          </div>

          {/* Status Alert Banner per Tahap Alur PO */}
          {isPendingAcc ? (
            <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <ClockIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-amber-950">Menunggu ACC Pesanan</span>
                <p className="text-[11px] text-amber-800">Pesanan sedang diverifikasi oleh Admin. Pembayaran DP akan dibuka setelah pesanan disetujui.</p>
              </div>
            </div>
          ) : !isDpAcc ? (
            <div className="bg-sky-50/80 border border-sky-200/90 rounded-2xl p-3.5 text-xs text-sky-900 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
                <CreditCardIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-sky-950">Menunggu Pembayaran DP</span>
                <p className="text-[11px] text-sky-800">Pesanan disetujui. Silakan selesaikan pembayaran DP agar masuk antrian produksi pabrik.</p>
              </div>
            </div>
          ) : !isReady ? (
            <div className="bg-stone-100/90 border border-stone-200 rounded-2xl p-3.5 text-xs text-stone-800 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-stone-200/80 text-stone-700 flex items-center justify-center shrink-0 mt-0.5">
                <ClockIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-stone-900">Dalam Proses Produksi</span>
                <p className="text-[11px] text-stone-600">
                  {isPelunasanAcc
                    ? 'DP & Pelunasan telah terverifikasi. Barang masih dalam tahap produksi (Menunggu Ready). Pengisian alamat pengiriman akan dibuka setelah barang Ready.'
                    : 'DP terverifikasi. Pengisian alamat pengiriman akan dibuka setelah pesanan siap kirim.'}
                </p>
              </div>
            </div>
          ) : !isAddressConfirmed ? (
            <div className="bg-[#6B1416]/5 border border-[#6B1416]/20 rounded-2xl p-3.5 text-xs text-stone-900 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#6B1416]/10 text-[#6B1416] flex items-center justify-center shrink-0 mt-0.5">
                <TruckIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-[#6B1416]">Barang Ready — Konfirmasi Alamat</span>
                <p className="text-[11px] text-stone-600">Produksi selesai. Lengkapi alamat pengiriman di bawah, lalu klik <strong>Konfirmasi Alamat</strong>.</p>
              </div>
            </div>
          ) : !hasOngkir ? (
            <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <ClockIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-amber-950">Menunggu Penimbangan Ongkir</span>
                <p className="text-[11px] text-amber-800">Alamat telah dikonfirmasi. Admin Finance sedang menimbang paket dan menentukan nominal ongkos kirim.</p>
              </div>
            </div>
          ) : !isPelunasanAcc ? (
            <div className="bg-sky-50/80 border border-sky-200/90 rounded-2xl p-3.5 text-xs text-sky-950 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
                <CreditCardIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-sky-950">Menunggu Pembayaran Pelunasan</span>
                <p className="text-[11px] text-sky-800">Silakan selesaikan pembayaran pelunasan produk sebesar <strong className="whitespace-nowrap tabular-nums">{formatRupiah(pelunasanNominal)}</strong>.</p>
              </div>
            </div>
          ) : !isOngkirLunas ? (
            <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 text-xs text-amber-950 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <CreditCardIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-amber-950">Menunggu Pembayaran Ongkos Kirim</span>
                <p className="text-[11px] text-amber-800">Pelunasan produk selesai. Silakan upload bukti pembayaran ongkos kirim sebesar <strong className="whitespace-nowrap tabular-nums">{formatRupiah(ongkirAmount)}</strong>.</p>
              </div>
            </div>
          ) : (order?.resi || order?.trackingNumber) ? (
            <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-xs text-stone-900 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-stone-200/80 text-stone-700 flex items-center justify-center shrink-0 mt-0.5">
                <TruckIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-stone-900">Pesanan Dalam Pengiriman</span>
                <p className="text-[11px] text-stone-600">Nomor Resi: <strong className="font-mono">{order.resi || order.trackingNumber}</strong> ({order.courier || selectedCourier}).</p>
              </div>
            </div>
          ) : (
            <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-2xl p-3.5 text-xs text-emerald-950 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                <CheckIcon className="w-4 h-4" />
              </div>
              <div className="leading-snug space-y-0.5">
                <span className="font-bold text-emerald-950">Pesanan Selesai (Lunas)</span>
                <p className="text-[11px] text-emerald-800">Seluruh tagihan telah lunas dan paket siap diserahkan ke ekspedisi.</p>
              </div>
            </div>
          )}

          {/* Biaya Platform */}
          <div className="space-y-0.5">
            <p className="text-[11px] text-stone-500 font-medium">Biaya Platform</p>
            <p className="font-bold text-stone-900 whitespace-nowrap tabular-nums">Rp 0</p>
          </div>

          {/* Metode Pengiriman */}
          <div className="space-y-1">
            <p className="text-[11px] text-stone-500 font-medium">Metode Pengiriman</p>
            <p className="text-[11px] text-sky-600 font-medium">
              Estimasi Total Berat Produk: <strong>{(totalQty * 0.3).toFixed(1)} Kg</strong>
            </p>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-stone-800 font-semibold">{selectedCourier || order?.courier || (order?.aturSebelumKirim ? 'Ditentukan Sebelum Pengiriman' : 'Pilih Ekspedisi')}</p>
                <p className="text-[11px] text-amber-700 font-semibold italic">
                  {hasOngkir
                    ? `Total Ongkos Kirim: ${formatRupiah(ongkirAmount)}`
                    : (order?.aturSebelumKirim || !hasOngkir)
                      ? 'Ongkos Kirim: Rp 0 (Ditagih Menyusul saat barang siap dikirim)'
                      : '(Ongkos kirim di-update Admin setelah barang Ready & ditimbang)'}
                </p>
                {hasOngkir && addressGroups.some((g) => g.ongkir > 0) && (
                  <div className="mt-1.5 space-y-0.5 text-[10px] text-stone-600 bg-stone-50 border border-stone-200/80 rounded-lg px-2.5 py-1.5">
                    <p className="font-bold text-stone-700">Rincian Ongkir per Alamat:</p>
                    {addressGroups.map((g, idx) => (
                      <p key={g.key || idx}>
                        • {g.address?.recipient || g.address?.name || `Alamat #${idx + 1}`}
                        {g.courier?.name ? ` (${g.courier.name})` : ''}:{' '}
                        <strong className="text-stone-900 whitespace-nowrap tabular-nums">
                          {g.ongkir > 0 ? formatRupiah(g.ongkir) : 'Belum diisi'}
                        </strong>
                        {g.weight > 0 ? ` · ${g.weight} kg` : ''}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isReady && !selectedCourier && !order?.courier && (
                  <button
                    type="button"
                    onClick={() => setIsCourierModalOpen(true)}
                    className="bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[10px] px-3 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    Pilih Ekspedisi
                  </button>
                )}

                {!hasOngkir ? (
                  <span
                    className="bg-stone-100 border border-stone-200 text-stone-400 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 flex items-center gap-1 cursor-not-allowed shadow-2xs select-none"
                    title="Pembayaran ongkos kirim terkunci sampai Admin Finance menginput nominal ongkir resmi setelah paket selesai ditimbang di gudang."
                  >
                    <span>Upload Bukti TF</span>
                  </span>
                ) : isOngkirLunas ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <CheckIcon className="w-3 h-3" /> Lunas / Terverifikasi
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewProof(localPayments.ongkir || {
                        title: 'Ongkos Kirim',
                        nominal: ongkirAmount,
                        bank: order?.ongkirBank || 'BCA (PT Afathar Niaga Indonesia)',
                        status: 'Lunas',
                        image: order?.ongkirProof || '',
                        date: order?.ongkirSubmittedAt || order?.date || '',
                        note: order?.ongkirNote || ''
                      })}
                      className="border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold text-[10px] px-2.5 py-1 rounded-md transition cursor-pointer flex items-center gap-1"
                    >
                      <EyeIcon className="w-3 h-3" />
                      <span>Lihat Bukti</span>
                    </button>
                  </div>
                ) : isOngkirRejected ? (
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        Ditolak Finance
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenProof(`Ongkos Kirim ${summaryTitle}`, ongkirAmount, { type: 'ongkir', isOngkir: true })}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] px-3.5 py-1.5 rounded-lg transition shrink-0 cursor-pointer shadow-xs flex items-center gap-1"
                      >
                        <span>Upload Ulang Bukti TF</span>
                      </button>
                    </div>
                    {order?.ongkirNote && (
                      <span className="text-[10px] text-rose-600 font-medium">Alasan: {order.ongkirNote}</span>
                    )}
                  </div>
                ) : isOngkirWaiting ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                      Menunggu ACC Admin
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewProof(localPayments.ongkir || {
                        title: 'Ongkos Kirim',
                        nominal: ongkirAmount,
                        bank: order?.ongkirBank || 'BCA (PT Afathar Niaga Indonesia)',
                        status: 'Menunggu Validasi',
                        image: order?.ongkirProof || '',
                        date: order?.ongkirSubmittedAt || order?.date || '',
                        note: order?.ongkirNote || ''
                      })}
                      className="border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold text-[10px] px-2.5 py-1 rounded-md transition cursor-pointer flex items-center gap-1"
                    >
                      <EyeIcon className="w-3 h-3" />
                      <span>Lihat Bukti</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpenProof(`Ongkos Kirim ${summaryTitle}`, ongkirAmount, { type: 'ongkir', isOngkir: true })}
                    className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[10px] px-3.5 py-1.5 rounded-lg transition shrink-0 cursor-pointer shadow-xs flex items-center gap-1"
                  >
                    <span>Upload Bukti TF</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Dynamic Multi-Stage Installments (Cicilan > 2x / 3x Sesuai Publikasi Katalog Admin) */}
          {order?.paymentStages && order.paymentStages.length >= 2 ? (
            order.paymentStages.map((stg, sIdx) => {
              const isFirst = sIdx === 0 || stg.type === 'dp';
              const isLast = sIdx === order.paymentStages.length - 1 || stg.type === 'pelunasan';
              const stageKey = stg.type || `stage_${sIdx + 1}`;
              const localPay = localPayments[stageKey] || localPayments[stg.type];
              const isLunas = stg.status === 'Lunas' || stg.status === 'ACC' || localPay?.status === 'Lunas';
              const stgStatusLower = String(stg.status || localPay?.status || '').toLowerCase();
              const isRejected = !isLunas && (stgStatusLower.includes('tolak') || stgStatusLower.includes('reject'));
              const hasProof = !isRejected && Boolean(stg.proof || stg.payment?.image || localPay?.image);
              const isWaiting =
                !isLunas &&
                !isRejected &&
                (stg.status === 'Menunggu Verifikasi' || stg.status === 'Menunggu Validasi' || hasProof);

              const stageName = stageDisplayName(stg, sIdx, order.paymentStages.length);
              const stageTitle = `${stageName} ${summaryTitle}`;
              const nominal = isLast
                ? Number(stg.amount || pelunasanNominal)
                : Number(stg.amount || Math.round(totalItemsPrice * (stg.pct || 30) / 100));

              const prevStage = sIdx > 0 ? order.paymentStages[sIdx - 1] : null;
              const prevLunas = !prevStage || prevStage.status === 'Lunas' || prevStage.status === 'ACC' || localPayments[prevStage.type]?.status === 'Lunas' || isDpAcc;
              const rejNote = stg.payment?.rejectionReason || stg.payment?.note || localPay?.note || '';

              return (
                <div key={stg.id || sIdx} className="pt-2 border-t border-stone-100 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-stone-800">{stageTitle}</p>
                      {isLunas ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckIcon className="w-3 h-3" /> Lunas / Terverifikasi
                        </span>
                      ) : isRejected ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                          Ditolak Finance (Upload Ulang)
                        </span>
                      ) : isWaiting ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          Menunggu ACC Admin
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[#2563EB] font-bold text-xs mt-0.5 whitespace-nowrap tabular-nums">
                      {formatRupiah(nominal)} ({stg.pct}%)
                    </p>
                    <p className="text-[10px] text-stone-500 mt-0.5">
                      Bayar sebelum {formatDateIndo(stg.date || (isFirst ? dpDue : pelunasanDue))}
                    </p>
                    {isRejected && rejNote && (
                      <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                        Alasan penolakan: {rejNote}
                      </p>
                    )}
                  </div>

                  {isRejected ? (
                    <button
                      onClick={() => handleOpenProof(stageTitle, nominal, { ...stg, displayName: stageName })}
                      className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                    >
                      Upload Ulang Bukti
                    </button>
                  ) : hasProof || isLunas || (localPay && localPay.status !== 'Ditolak') ? (
                    <button
                      onClick={() => setPreviewProof(localPay || {
                        title: stageTitle,
                        nominal: nominal,
                        bank: stg.payment?.bank || order?.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
                        status: isLunas ? 'Lunas' : 'Menunggu Validasi',
                        image: stg.proof || stg.payment?.image || '',
                        date: stg.payment?.date || order?.date || '',
                        note: stg.payment?.note || ''
                      })}
                      className="bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer flex items-center gap-1.5 shadow-2xs"
                      title="Lihat Bukti Transfer"
                    >
                      <EyeIcon className="w-3.5 h-3.5 text-[#6B1416]" />
                      <span>Lihat Bukti</span>
                    </button>
                  ) : isFirst && isPendingAcc ? (
                    <span
                      className="bg-stone-100 border border-stone-200 text-stone-500 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 flex items-center gap-1 cursor-not-allowed shadow-2xs"
                      title="Menunggu persetujuan Admin Marketing sebelum pembayaran DP"
                    >
                      <span>Menunggu ACC Admin</span>
                    </span>
                  ) : !prevLunas ? (
                    <span
                      className="bg-stone-100 border border-stone-200 text-stone-400 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 cursor-not-allowed shadow-2xs"
                      title="Selesaikan pembayaran tahap sebelumnya terlebih dahulu"
                    >
                      <span>Menunggu Tahap {sIdx}</span>
                    </span>
                  ) : isLast && !isReady ? (
                    <span
                      className="bg-stone-100 border border-stone-200 text-stone-400 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 cursor-not-allowed shadow-2xs"
                      title="Pelunasan dibuka setelah barang selesai diproduksi"
                    >
                      <span>Menunggu Ready</span>
                    </span>
                  ) : (
                    <button
                      onClick={() => handleOpenProof(stageTitle, nominal, { ...stg, displayName: stageName })}
                      className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                    >
                      Upload Bukti Pembayaran
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <>
              {/* DP Termin Card */}
              {(() => {
                const isDpRej = !isDpAcc && (String(order?.dpStatus || '').toLowerCase().includes('tolak') || localPayments.dp?.status === 'Ditolak');
                const dpHasProof = !isDpRej && Boolean(order?.dpProof || localPayments.dp?.image || (localPayments.dp && localPayments.dp.status !== 'Ditolak'));
                return (
              <div className="pt-2 border-t border-stone-100 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-stone-800">Dp {summaryTitle}</p>
                    {localPayments.dp?.status === 'Lunas' || isDpAcc ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckIcon className="w-3 h-3" /> Lunas / Terverifikasi
                      </span>
                    ) : isDpRej ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        Ditolak Finance (Upload Ulang)
                      </span>
                    ) : dpHasProof ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                        Menunggu ACC Admin
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[#2563EB] font-bold text-xs mt-0.5 whitespace-nowrap tabular-nums">
                    {formatRupiah(dpNominal)} ({dpPct}%)
                  </p>
                  <p className="text-[10px] text-stone-500 mt-0.5">Bayar sebelum {formatDateIndo(dpDue)}</p>
                  {isDpRej && order?.dpNote && (
                    <p className="text-[10px] text-rose-600 font-medium mt-0.5">Alasan penolakan: {order.dpNote}</p>
                  )}
                </div>
                {isDpRej ? (
                  <button
                    onClick={() => handleOpenProof(`DP ${summaryTitle} (${dpPct}%)`, dpNominal, { type: 'dp', displayName: 'DP' })}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                  >
                    Upload Ulang Bukti
                  </button>
                ) : isDpAcc || dpHasProof ? (
                  <button
                    onClick={() => setPreviewProof(localPayments.dp || {
                      title: 'DP',
                      nominal: dpNominal,
                      bank: order?.dpBank || 'BCA (PT Afathar Niaga Indonesia)',
                      status: isDpAcc ? 'Lunas' : 'Menunggu Validasi',
                      image: order?.dpProof || '',
                      date: order?.dpSubmittedAt || order?.date || '',
                      note: order?.dpNote || ''
                    })}
                    className="bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer flex items-center gap-1.5 shadow-2xs"
                    title="Lihat Bukti Transfer"
                  >
                    <EyeIcon className="w-3.5 h-3.5 text-[#6B1416]" />
                    <span>Lihat Bukti</span>
                  </button>
                ) : isPendingAcc ? (
                  <span
                    className="bg-stone-100 border border-stone-200 text-stone-500 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 flex items-center gap-1 cursor-not-allowed shadow-2xs"
                    title="Menunggu persetujuan Admin Marketing sebelum pembayaran DP"
                  >
                    <span>Menunggu ACC Admin</span>
                  </span>
                ) : (
                  <button
                    onClick={() =>
                      handleOpenProof(
                        `DP ${summaryTitle} (${dpPct}%)`,
                        dpNominal,
                        { type: 'dp', displayName: 'DP' }
                      )
                    }
                    className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                  >
                    Upload Bukti Pembayaran
                  </button>
                )}
              </div>
                );
              })()}

              {/* Pelunasan Termin Card */}
              {(() => {
                const isPelRej = !isPelunasanAcc && (String(order?.pelunasanStatus || '').toLowerCase().includes('tolak') || localPayments.pelunasan?.status === 'Ditolak');
                const pelHasProof = !isPelRej && Boolean(order?.pelunasanProof || localPayments.pelunasan?.image || (localPayments.pelunasan && localPayments.pelunasan.status !== 'Ditolak'));
                return (
              <div className="pt-2 border-t border-stone-100 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-stone-800">
                      Pelunasan {summaryTitle}
                    </p>
                    {localPayments.pelunasan?.status === 'Lunas' || isPelunasanAcc ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckIcon className="w-3 h-3" /> Lunas / Terverifikasi
                      </span>
                    ) : isPelRej ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        Ditolak Finance (Upload Ulang)
                      </span>
                    ) : pelHasProof ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                        Menunggu ACC Admin
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[#2563EB] font-bold text-xs mt-0.5 whitespace-nowrap tabular-nums">
                    {formatRupiah(pelunasanNominal)}
                  </p>
                  <p className="text-[10px] text-stone-500 mt-0.5">Bayar sebelum {formatDateIndo(pelunasanDue)}</p>
                  {isPelRej && order?.pelunasanNote && (
                    <p className="text-[10px] text-rose-600 font-medium mt-0.5">Alasan penolakan: {order.pelunasanNote}</p>
                  )}
                </div>
                {isPelRej ? (
                  <button
                    onClick={() => handleOpenProof(`Pelunasan ${summaryTitle}`, pelunasanNominal, { type: 'pelunasan', displayName: 'Pelunasan' })}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                  >
                    Upload Ulang Bukti
                  </button>
                ) : isPelunasanAcc || pelHasProof ? (
                  <button
                    onClick={() => setPreviewProof(localPayments.pelunasan || {
                      title: 'Pelunasan',
                      nominal: pelunasanNominal,
                      bank: order?.pelunasanBank || 'BCA (PT Afathar Niaga Indonesia)',
                      status: isPelunasanAcc ? 'Lunas' : 'Menunggu Validasi',
                      image: order?.pelunasanProof || '',
                      date: order?.pelunasanSubmittedAt || order?.date || '',
                      note: order?.pelunasanNote || ''
                    })}
                    className="bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer flex items-center gap-1.5 shadow-2xs"
                    title="Lihat Bukti Transfer"
                  >
                    <EyeIcon className="w-3.5 h-3.5 text-[#6B1416]" />
                    <span>Lihat Bukti</span>
                  </button>
                ) : !isDpAcc ? (
                  <span
                    className="bg-stone-100 border border-stone-200 text-stone-400 font-bold text-[10px] px-3 py-1.5 rounded-lg shrink-0 cursor-not-allowed shadow-2xs"
                    title="Selesaikan pembayaran DP terlebih dahulu"
                  >
                    <span>Menunggu DP</span>
                  </span>
                ) : (
                  <button
                    onClick={() =>
                      handleOpenProof(
                        `Pelunasan ${summaryTitle}`,
                        pelunasanNominal,
                        { type: 'pelunasan', displayName: 'Pelunasan' }
                      )
                    }
                    className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                  >
                    Upload Bukti Pembayaran
                  </button>
                )}
              </div>
                );
              })()}
            </>
          )}

          {/* Final steps */}
          <div className="pt-2 text-stone-400 space-y-1">
            <p>Pesanan Dikirim</p>
            <p>Pesanan Selesai</p>
          </div>

        </div>

      </div>

      {/* Product List Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/80 space-y-6">
        
        {/* Store Title Bar */}
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full overflow-hidden border border-[#6B1416]/20 bg-stone-100 shrink-0 shadow-2xs">
              <img
                src="/logo.jpg"
                alt="Afatharshop Official"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = '/logo-nobg.png';
                }}
              />
            </div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-sm sm:text-base text-stone-900 tracking-tight">
                Afatharshop
              </h4>
              <span className="text-[10px] font-semibold text-[#6B1416] bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-full">
                Official Store
              </span>
            </div>
          </div>

          {/* Status Batch PO Badge */}
          {isClosedPO ? (
            <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1.5 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-rose-600"></span>
              PO Telah Ditutup (Terkunci untuk Pabrik)
            </span>
          ) : (
            <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1.5 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse"></span>
              PO Aktif Terbuka
            </span>
          )}
        </div>

        {/* Product Table Header */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 font-bold bg-stone-50/50">
                <th className="py-2.5 px-3">Produk</th>
                <th className="py-2.5 px-3 text-center">Alokasi Alamat</th>
                <th className="py-2.5 px-3 text-right">Harga</th>
                <th className="py-2.5 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.map((item, itemIdx) => {
                const allocated = (item.splits || []).reduce((s, sp) => s + (Number(sp.qty) || 0), 0);
                const addon = Number(item.addon) || 0;
                return (
                <tr key={item.id || item.variantId || item.title || itemIdx} className="hover:bg-stone-50/50 transition">
                  {/* Product Info */}
                  <td className="py-4 px-3">
                    <div className="flex gap-3">
                      <img
                        src={item.image}
                        alt={item.title}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-stone-200 shadow-2xs"
                      />
                      <div className="space-y-1 min-w-0">
                        <h5 className="font-bold text-stone-900 leading-snug text-xs sm:text-sm">{item.title}</h5>
                        <p className="text-[11px] text-stone-600 font-medium">Varian: {item.variant}</p>
                        <p className="text-[10px] text-stone-500 flex items-center gap-1">
                          <ClockIcon className="w-3 h-3 text-stone-400 shrink-0" />
                          <span>Jatuh tempo: {formatDateIndo(item.dueDate || order?.pelunasanDueDate || order?.readyEstimate || order?.closeDate) !== '-' ? formatDateIndo(item.dueDate || order?.pelunasanDueDate || order?.readyEstimate || order?.closeDate) : 'Sesuai jadwal PO'}</span>
                        </p>
                        {addon > 0 && (
                          <p className="text-[10px] font-semibold text-amber-700 whitespace-nowrap tabular-nums">
                            + Tambahan {formatRupiah(addon)}/pcs (di luar diskon)
                          </p>
                        )}
                        <p className="text-xs font-bold text-[#6B1416] whitespace-nowrap tabular-nums">
                          Sub total: {formatRupiah(item.subtotal || ((Number(item.price) || 0) * (Number(item.qty) || 1)))}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Qty Badge */}
                  <td className="py-4 px-3 text-center">
                    {allocated > 0 ? (
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          allocated >= (Number(item.qty) || 1)
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                        }`}
                      >
                        {allocated}/{item.qty} pcs dialokasikan
                      </span>
                    ) : (
                      <span className="inline-block px-3 py-1 rounded-full text-[11px] font-medium bg-stone-100 text-stone-600 border border-stone-200 whitespace-nowrap">
                        Belum dibagi ({item.qty} pcs)
                      </span>
                    )}
                    {item.splits && item.splits.length > 0 && (
                      <p className="text-[10px] text-sky-600 font-medium mt-1">
                        ✓ {item.splits.length} alamat aktif
                      </p>
                    )}
                  </td>

                  {/* Price */}
                  <td className="py-4 px-3 text-right tabular-nums">
                    <p className="font-bold text-stone-900 text-xs sm:text-sm whitespace-nowrap">{formatRupiah(item.price)}</p>
                    <p className="text-[10px] text-stone-400 font-medium whitespace-nowrap">
                      {addon > 0
                        ? `Mitra: ${formatRupiah(item.price)} + ${formatRupiah(addon)}`
                        : 'Normal'}
                    </p>
                  </td>

                  {/* Action Buttons: Edit, Atur Alamat, Hapus */}
                  <td className="py-4 px-3 text-center">
                    {!isClosedPO ? (
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditingItem(item);
                            setIsAddModalOpen(true);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 border border-sky-300 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        >
                          <PencilIcon className="w-3 h-3 text-sky-600" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={() => setDeleteTargetItem(item)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-300 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        >
                          <TrashIcon className="w-3 h-3 text-rose-500" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    ) : (
                      <span className="inline-block px-2.5 py-1 bg-stone-50 border border-stone-200 rounded-md text-[10px] font-medium text-stone-500">
                        Terkunci (Close PO)
                      </span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* BOTTOM ACTION BUTTONS: USER CORE REQUIREMENT:
            "mitra dapat tambah produk, hapus, edit sebelum close PO. Jika sudah close po, tombol tambah produk hilang."
        */}
        <div className="pt-2">
          {!isClosedPO ? (
            <div className="flex flex-wrap items-center gap-3">
              {/* Tambah Produk Button (Grey border button) */}
              <button
                onClick={() => {
                  setEditingItem(null);
                  setIsAddModalOpen(true);
                }}
                className="px-4 py-2 border border-stone-300 hover:bg-stone-50 text-stone-800 text-xs font-bold rounded-xl transition cursor-pointer shadow-2xs"
              >
                + Tambah Produk
              </button>

              {/* Tambah Alamat Penerima Button (Blue border button) */}
              {isReady && !hasOngkir && (
                <button
                  onClick={() => {
                    setPickingAddressFor('split');
                    setIsAddressPickerOpen(true);
                  }}
                  className="px-4 py-2 border border-sky-400 hover:bg-sky-50 text-sky-700 text-xs font-bold rounded-xl transition cursor-pointer shadow-2xs flex items-center gap-1.5"
                >
                  <MapPinIcon className="w-3.5 h-3.5 text-sky-600" />
                  <span>+ Tambah Alamat Penerima</span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-3.5 bg-amber-50/70 rounded-xl border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangleIcon className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong className="font-semibold text-amber-950">PO Sudah Ditutup:</strong>
                <span className="text-amber-800 ml-1">
                  Jumlah pesanan telah dikunci untuk proses produksi pabrik. Penambahan atau perubahan varian produk tidak dapat dilakukan.
                </span>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Alamat Lain Section */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/80 space-y-4">
        
        {/* Banner Status Alamat Berdasarkan Alur PO */}
        {!isReady && (
          <div className="bg-stone-50/80 border border-stone-200/90 rounded-2xl p-4 flex items-start gap-3.5 text-stone-700">
            <div className="w-9 h-9 rounded-xl bg-stone-200/70 text-stone-600 flex items-center justify-center shrink-0 mt-0.5">
              <ClockIcon className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-stone-900 text-xs sm:text-sm">Dalam Tahap Produksi</h4>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-stone-200/70 text-stone-700">
                  Menunggu Ready
                </span>
              </div>
              <p className="text-xs text-stone-500 leading-relaxed">
                Pengisian dan konfirmasi alamat pengiriman akan dibuka setelah barang selesai diproduksi pabrik.
              </p>
            </div>
          </div>
        )}

        {isReady && !isAddressConfirmed && (
          <div className="bg-stone-50/90 rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-xs flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#6B1416]/10 text-[#6B1416] flex items-center justify-center shrink-0 mt-0.5 border border-[#6B1416]/20">
              <TruckIcon className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-bold text-stone-900 text-sm tracking-tight">Konfirmasi Alamat Pengiriman (Dropship)</h4>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Siap Dikirim
                </span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Pesanan telah selesai diproduksi. Tentukan atau periksa detail alamat tujuan di bawah, lalu klik tombol <strong>Konfirmasi Alamat &amp; Ajukan Cek Ongkir</strong> di bagian bawah untuk proses perhitungan ongkir oleh Admin.
              </p>
            </div>
          </div>
        )}

        {isAddressConfirmed && (
          <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs transition ${
            hasOngkir
              ? 'bg-emerald-50/50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50/40 border-amber-200/80 text-amber-950'
          }`}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                hasOngkir
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100/80 text-amber-700'
              }`}>
                {hasOngkir ? <CheckIcon className="w-4 h-4" /> : <ClockIcon className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-bold text-stone-900 text-xs sm:text-sm">
                    {hasOngkir ? 'Ongkos Kirim Telah Diinput' : 'Alamat Dikonfirmasi'}
                  </h4>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                    hasOngkir
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {hasOngkir ? 'Siap Pelunasan' : 'Menunggu Penimbangan Admin'}
                  </span>
                </div>
                <p className="text-stone-600 text-xs mt-0.5 leading-relaxed">
                  {hasOngkir
                    ? `Biaya pengiriman ${formatRupiah(ongkirAmount)} (${order?.courier || selectedCourier || 'Ekspedisi'}) telah ditambahkan ke rincian tagihan.`
                    : 'Data alamat telah diterima Admin Finance untuk proses penimbangan paket dan kalkulasi ongkir.'}
                </p>
              </div>
            </div>

            {!hasOngkir && (
              <span
                className="text-[10px] font-bold text-stone-600 bg-stone-100 border border-stone-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0"
                title="Alamat & alokasi barang terkunci sampai Admin menginput ongkos kirim"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-amber-600">
                  <path fillRule="evenodd" d="M10 2a4 4 0 0 0-4 4v2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1V6a4 4 0 0 0-4-4Zm2 6V6a2 2 0 1 0-4 0v2h4Z" clipRule="evenodd" />
                </svg>
                <span>Terkunci — menunggu input ongkir Admin</span>
              </span>
            )}
          </div>
        )}

        {/* Header Address (Dropship) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 text-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[#2563EB] font-bold flex items-center gap-1.5">
                <MapPinIcon className="w-4 h-4 text-[#2563EB]" />
                <span className="text-sm">Alamat Pengiriman (Dropship)</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 font-bold text-[10px]">
                {addressGroups.length} Alamat
              </span>
            </div>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Gunakan fitur ini jika pesanan ingin dikirim langsung ke pelanggan (Dropship) atau dipecah ke beberapa alamat penerima yang berbeda.
            </p>
          </div>

          {canManageAddress && (
            <button
              type="button"
              onClick={() => {
                setPickingAddressFor('split');
                setIsAddressPickerOpen(true);
              }}
              className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <MapPinIcon className="w-3.5 h-3.5 text-white" />
              <span>+ Tambah Alamat Penerima</span>
            </button>
          )}
        </div>

        {/* Daftar alamat tambahan */}
        {addressGroups.length === 0 ? (
          <div className="p-6 bg-stone-50 rounded-2xl border border-stone-200 text-center space-y-3">
            <div className="space-y-1">
              <p className="font-bold text-stone-700 text-xs">Belum ada alamat tambahan</p>
              <p className="text-[11px] text-stone-400 max-w-md mx-auto leading-relaxed">
                Klik &ldquo;Tambah Alamat Penerima&rdquo; lalu pilih produk yang dikirim ke alamat tersebut.
              </p>
            </div>
            {canManageAddress && (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPickingAddressFor('split');
                    setIsAddressPickerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
                >
                  <MapPinIcon className="w-3.5 h-3.5 text-white" />
                  <span>+ Tambah Alamat Penerima</span>
                </button>
                {primaryAddress && (
                  <button
                    type="button"
                    onClick={handleUsePrimaryAddress}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-stone-100 text-stone-800 font-bold text-xs rounded-xl border border-stone-300 shadow-2xs transition cursor-pointer"
                  >
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Gunakan Alamat Saya ({primaryAddress.recipient || primaryAddress.name})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {addressGroups.map((group) => {
              // Saat alamat sudah terkunci & mitra belum sempat split,
              // tampilkan seluruh item pesanan sebagai alokasi implisit.
              const displayRows = group.rows.length > 0
                ? group.rows
                : !canManageAddress && items.length > 0
                  ? items.map((item) => ({
                      item,
                      split: { id: `fallback-${item.id}`, qty: Number(item.qty) || 1 }
                    }))
                  : [];
              return (
              <div
                key={group.address?.id ?? group.address?.recipient}
                className="border border-stone-200 rounded-2xl overflow-hidden"
              >
                {/* Address header */}
                <div className="p-3.5 bg-sky-50/70 flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <MapPinIcon className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-stone-900">
                        {group.address?.recipient || group.address?.name || 'Penerima'}
                      </p>
                      <p className="text-[10px] text-stone-600 leading-snug line-clamp-2">
                        {group.address?.address}
                      </p>
                      <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                        {group.address?.phone}
                      </p>
                      {(group.senderName || group.senderPhone || senderIdentity?.name) && (
                        <p className="text-[10px] text-purple-700 font-semibold mt-0.5">
                          Pengirim: {group.senderName || senderIdentity.name}
                          {(group.senderPhone || senderIdentity.phone)
                            ? ` (${group.senderPhone || senderIdentity.phone})`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {group.courier?.name ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center gap-1">
                        <TruckIcon className="w-3 h-3" />
                        {group.courier.name}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[10px]">
                        Belum ada jasa kirim
                      </span>
                    )}
                    {(group.resi || order?.resi || order?.trackingNumber) && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 border border-sky-200 font-mono font-bold text-[10px]">
                        Resi: {group.resi || order?.resi || order?.trackingNumber}
                      </span>
                    )}
                    {group.ongkir > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[10px] whitespace-nowrap tabular-nums">
                        Ongkir: {formatRupiah(group.ongkir)}
                        {group.weight > 0 ? ` · ${group.weight} kg` : ''}
                      </span>
                    )}
                    {canManageAddress && (
                      <>
                        {(addressGroups.length > 1 || group.rows.length === 0) && (
                          <button
                            type="button"
                            onClick={() => handleRemoveAddress(group.address)}
                            className="text-[11px] font-semibold text-rose-600 hover:bg-rose-50 px-2 py-1.5 rounded-lg cursor-pointer"
                          >
                            Hapus Alamat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openCourierFor(group.address, group.courier)}
                          className="border border-emerald-500 text-emerald-700 hover:bg-emerald-50 font-bold text-[11px] px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <TruckIcon className="w-3 h-3" />
                          {group.courier?.name ? 'Ubah Jasa Kirim' : 'Pilih Jasa Kirim'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openAllocationFor(group.address)}
                          className="bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[11px] px-3.5 py-1.5 rounded-lg transition cursor-pointer shadow-2xs flex items-center gap-1"
                        >
                          <span>Pilih Produk</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Products assigned to this address */}
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="bg-stone-50 text-stone-500 font-bold text-[10px] border-b border-stone-200">
                      <th className="px-3 py-2">Produk</th>
                      <th className="px-3 py-2 text-center w-16">Qty</th>
                      <th className="px-3 py-2 text-center w-24">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {displayRows.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-4 text-center text-stone-400 italic">
                          <div className="space-y-1.5">
                            <p>{canManageAddress ? 'Belum ada produk. Klik tombol di bawah untuk mengatur produk ke alamat ini.' : 'Belum ada produk pada pesanan ini.'}</p>
                            {canManageAddress && (
                              <button
                                type="button"
                                onClick={() => openAllocationFor(group.address)}
                                className="inline-flex items-center gap-1 bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition cursor-pointer shadow-2xs"
                              >
                                <span>+ Pilih Produk</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      displayRows.map(({ item, split }) => (
                        <tr key={split.id}>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-stone-800">{item.title}</p>
                            <p className="text-[10px] text-stone-500">{item.variant}</p>
                          </td>
                          <td className="px-3 py-2 text-center font-bold text-stone-700 tabular-nums">
                            {split.qty}x
                          </td>
                          <td className="px-3 py-2 text-center">
                            {canManageAddress && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSingleSplit(item.id, split.id)}
                                className="px-2 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              );
            })}
          </div>
        )}

        {/* Footer Section: Konfirmasi Alamat di Bawah Sesuai Permintaan Mitra */}
        <div className="pt-4 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-stone-500 text-[11px] leading-relaxed">
            {isReady && !isAddressConfirmed ? (
              <span className="text-stone-600">
                Pastikan pilihan jasa ekspedisi dan alokasi produk di atas telah sesuai sebelum mengajukan cek ongkir.
              </span>
            ) : isAddressConfirmed ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                <CheckIcon className="w-4 h-4" /> Alamat pengiriman telah dikonfirmasi ke Admin Finance.
              </span>
            ) : (
              <span>Alamat penerima dapat disesuaikan selama periode PO berlangsung.</span>
            )}
          </div>

          {isReady && !isAddressConfirmed && (
            <button
              type="button"
              onClick={handleConfirmAddressSubmit}
              disabled={isSubmittingAddress}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#6B1416] hover:bg-[#520C0E] active:scale-[0.99] text-white font-bold text-xs shadow-xs hover:shadow transition disabled:opacity-60 cursor-pointer shrink-0 ml-auto"
            >
              {isSubmittingAddress ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <CheckIcon className="w-4 h-4" />
                  <span>Konfirmasi Alamat &amp; Ajukan Cek Ongkir</span>
                </>
              )}
            </button>
          )}
        </div>

      </div>

      {/* Bottom Section: Alamat Penagihan & Rincian Pembayaran */}
      <div className="bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-2">
          
          {/* Left: Alamat Penagihan (Nama, Kontak, Alamat - Bersih langsung pada background putih) */}
          <div className="p-5 sm:p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-sm sm:text-base text-stone-900">
                  Alamat Penagihan
                </h4>
                <span className="text-[10px] text-stone-400 font-medium">
                  Sinkron Alamat Utama
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-stone-600 leading-relaxed">
                <p className="font-bold text-stone-900 text-sm">
                  {billingName}
                </p>
                {billingPhone && (
                  <p className="text-stone-700">
                    {billingPhone.startsWith('0')
                      ? `(+62) ${billingPhone.slice(1)}`
                      : billingPhone.startsWith('+')
                        ? billingPhone
                        : `(+62) ${billingPhone}`}
                  </p>
                )}
                {billingEmail && (
                  <p className="text-stone-500 font-mono text-[11px]">
                    {billingEmail}
                  </p>
                )}
                {billingLevel && (
                  <div className="pt-0.5">
                    <span className="inline-block px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700 text-[9.5px] font-semibold">
                      {billingLevel}
                    </span>
                  </div>
                )}
                <p className="text-stone-700 pt-1 leading-relaxed">
                  {billingFullAddress}
                </p>
              </div>
            </div>

            <p className="text-[10.5px] text-stone-400 italic pt-2 border-t border-stone-100">
              * Alamat penagihan otomatis tersinkronisasi dari Alamat Utama Akun Mitra.
            </p>
          </div>

          {/* Right: Rincian Pembayaran (Menyatu dalam card dengan border-l pemisah) */}
          <div className="p-5 sm:p-6 border-t md:border-t-0 md:border-l border-stone-200 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <h4 className="font-bold text-sm sm:text-base text-stone-900">
                Rincian Pembayaran
              </h4>

              <div className="space-y-2.5 text-xs text-stone-600">
                <div className="flex justify-between items-center gap-2">
                  <span>Total harga</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">
                    {formatRupiah(totalItemsPrice)}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Biaya Platform</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">Rp 0</span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Ongkos kirim</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">
                    {hasOngkir ? formatRupiah(ongkirAmount) : 'Rp 0'}
                  </span>
                </div>

                {order?.paymentStages && order.paymentStages.length >= 2 ? (
                  <div className="pt-2 border-t border-dashed border-stone-200 space-y-1.5 text-[11px]">
                    {order.paymentStages.map((stg, sIdx) => {
                      const sNominal = Number(stg.amount || Math.round(totalItemsPrice * (stg.pct || 0) / 100));
                      return (
                        <div key={sIdx} className="flex justify-between gap-2 text-stone-500">
                          <span>Termin {stageDisplayName(stg, sIdx, order.paymentStages.length)} ({stg.pct}%)</span>
                          <span className="font-medium text-stone-800 whitespace-nowrap tabular-nums">{formatRupiah(sNominal)}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-dashed border-stone-200 space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2 text-stone-500">
                      <span>Termin DP ({dpPct}%)</span>
                      <span className="font-medium text-stone-800 whitespace-nowrap tabular-nums">{formatRupiah(dpNominal)}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-stone-500">
                      <span>Termin Pelunasan ({100 - dpPct}%)</span>
                      <span className="font-medium text-stone-800 whitespace-nowrap tabular-nums">{formatRupiah(pelunasanNominal)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-stone-200 flex justify-between items-center gap-2">
              <div>
                <p className="font-bold text-stone-900 text-xs sm:text-sm">Total Pembayaran</p>
                {!hasOngkir && (
                  <p className="text-[10px] text-stone-400">
                    (Ongkir dihitung sebelum pengiriman)
                  </p>
                )}
              </div>
              <span className="font-bold text-sm sm:text-base text-stone-900 whitespace-nowrap tabular-nums">
                {formatRupiah((totalItemsPrice || 0) + (hasOngkir ? (Number(ongkirAmount) || 0) : 0))}
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* MODAL 1: Tambah / Edit Produk (Image 4) */}
      <AddProductModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveProduct}
        initialData={editingItem}
        products={products}
        brands={brands}
        currentUser={currentUser}
        order={order}
      />

      {/* MODAL 2: Hapus Konfirmasi (Image 3) */}
      <DeleteConfirmModal
        isOpen={!!deleteTargetItem}
        onClose={() => setDeleteTargetItem(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus produk dari pesanan ini?"
        message={`Apakah Anda yakin ingin menghapus "${deleteTargetItem?.variant || ''}" dari pesanan ini sebelum PO ditutup?`}
      />

      {/* MODAL 3: Pilih Produk per Alamat */}
      <SplitAddressModal
        isOpen={isSplitModalOpen}
        address={allocationAddress}
        items={items}
        defaultSenderName={senderIdentity.name}
        defaultSenderPhone={senderIdentity.phone}
        onClose={() => {
          setIsSplitModalOpen(false);
          setAllocationAddress(null);
        }}
        onSave={handleSaveAllocations}
      />

      {/* MODAL 3b: Pilih Alamat Penerima */}
      {isAddressPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[88vh] overflow-y-auto shadow-2xl border border-stone-200 animate-in zoom-in-95">
            <div className="sticky top-0 bg-white px-5 py-4 border-b border-stone-100 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <MapPinIcon className="w-4 h-4 text-[#6B1416]" />
                <h4 className="font-bold text-sm text-stone-900">
                  {pickingAddressFor === 'primary'
                    ? 'Pilih Alamat Penagihan'
                    : 'Tambah Alamat Penerima (Split Alamat)'}
                </h4>
              </div>
              <button
                onClick={() => setIsAddressPickerOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-stone-500">
                  {pickingAddressFor === 'primary'
                    ? 'Pilih alamat dari buku alamat untuk identitas penagihan pesanan ini.'
                    : 'Pilih alamat dari buku alamat, lalu atur produk yang dikirim ke alamat tersebut.'}
                </p>
                <button
                  type="button"
                  onClick={() => setIsNewAddressModalOpen(true)}
                  className="px-3 py-1.5 bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1 shrink-0 shadow-2xs"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>+ Buat Alamat Baru</span>
                </button>
              </div>

              {addressBook
                .filter((addr) =>
                  pickingAddressFor === 'split'
                    ? !addressGroups.some((g) => String(g.address?.id) === String(addr.id))
                    : true
                )
                .map((addr) => {
                  const isCurrentPrimary =
                    pickingAddressFor === 'primary' &&
                    String(primaryAddress?.id) === String(addr.id);

                  return (
                    <button
                      key={addr.id}
                      onClick={() => {
                        if (pickingAddressFor === 'primary') {
                          setPrimaryAddress(addr);
                          setIsAddressPickerOpen(false);
                          setNotification(`Alamat penagihan diubah ke: ${addr.recipient || addr.name}`);
                          setTimeout(() => setNotification(''), 3000);
                        } else {
                          handlePickAddress(addr);
                        }
                      }}
                      className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer space-y-1 ${
                        isCurrentPrimary
                          ? 'border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500'
                          : 'border-stone-200 hover:border-sky-400 hover:bg-sky-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-stone-900">{addr.recipient || addr.name}</span>
                          {addr.label && (
                            <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-semibold">
                              {addr.label}
                            </span>
                          )}
                          {isCurrentPrimary && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                              Aktif Sekarang
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-stone-500 font-mono">{addr.phone}</span>
                      </div>
                      <p className="text-[11px] text-stone-600 leading-snug line-clamp-2">
                        {addr.address || formatFullAddress(addr)}
                      </p>
                      <p className="text-[10px] text-sky-700 font-semibold">
                        {addr.city}{addr.subdistrict ? ` — ${addr.subdistrict}` : ''}
                      </p>
                    </button>
                  );
                })}

              {addressBook.filter((addr) =>
                pickingAddressFor === 'split'
                  ? !addressGroups.some((g) => String(g.address?.id) === String(addr.id))
                  : true
              ).length === 0 && (
                <div className="text-center py-6 space-y-2">
                  <p className="text-[11px] text-stone-400 italic">
                    Belum ada alamat lain tersimpan di buku alamat.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsNewAddressModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#6B1416] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    <span>+ Buat Alamat Sekarang</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3b-2: Tambah Alamat Baru Langsung */}
      <AddressFormModal
        isOpen={isNewAddressModalOpen}
        onClose={() => setIsNewAddressModalOpen(false)}
        onSave={handleSaveNewAddress}
        currentUser={currentUser}
      />

      {/* MODAL 3c: Pilih Jasa Kirim per Alamat */}
      {courierTargetAddress && (
        <div
          onClick={() => setCourierTargetAddress(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 animate-in zoom-in-95 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-2 border-b border-stone-100">
              <div>
                <h4 className="font-bold text-stone-900 text-sm">Pilih Jasa Kirim</h4>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Alamat: <strong className="text-stone-700">{courierTargetAddress.recipient || courierTargetAddress.name}</strong> — {courierTargetAddress.city}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCourierTargetAddress(null)}
                className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-500">
              Ekspedisi khusus untuk kiriman ke alamat ini. Nominal ongkir dihitung dan di-update oleh Admin:
            </p>

            <div className="space-y-2 text-xs max-h-64 overflow-y-auto">
              {availableCouriers.map((courierName) => (
                <label
                  key={courierName}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                    courierChoice === courierName
                      ? 'bg-emerald-50/60 border-emerald-600 ring-1 ring-emerald-600'
                      : 'bg-white border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="addressCourierOption"
                      value={courierName}
                      checked={courierChoice === courierName}
                      onChange={() => setCourierChoice(courierName)}
                      className="text-emerald-600 focus:ring-emerald-600"
                    />
                    <span className="font-bold text-stone-800">{courierName}</span>
                  </div>
                  <span className="text-[10px] text-stone-400 italic">(Tarif di-update Admin)</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCourierTargetAddress(null)}
                className="px-4 py-2 border border-stone-300 rounded-xl text-stone-600 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveAddressCourier}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Simpan Jasa Kirim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Pilih Jasa Ekspedisi (Without Price) */}
      {isCourierModalOpen && (
        <div
          onClick={() => setIsCourierModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 animate-in zoom-in-95 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h4 className="font-bold text-stone-900 text-sm">Pilih Jasa Ekspedisi</h4>
              <button
                type="button"
                onClick={() => setIsCourierModalOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-500">
              Pilihan ekspedisi logistik yang disediakan distributor. Nominal ongkir akan dihitung dan di-update oleh Admin:
            </p>

            <div className="space-y-2 text-xs">
              {availableCouriers.map((courierName) => (
                <label
                  key={courierName}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                    selectedCourier === courierName
                      ? 'bg-rose-50/50 border-[#6B1416] ring-1 ring-[#6B1416]'
                      : 'bg-white border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="courierOption"
                      value={courierName}
                      checked={selectedCourier === courierName}
                      onChange={() => setSelectedCourier(courierName)}
                      className="text-[#6B1416] focus:ring-[#6B1416]"
                    />
                    <span className="font-bold text-stone-800">{courierName}</span>
                  </div>
                  <span className="text-[10px] text-stone-400 italic">(Tarif di-update Admin)</span>
                </label>
              ))}
            </div>

            <button
              onClick={() => {
                setIsCourierModalOpen(false);
                onUpdateOrder?.({
                  ekspedisi: selectedCourier,
                  invoice: orderInvoice || order?.orderNo || order?.id
                });
              }}
              className="w-full bg-[#6B1416] hover:bg-[#520C0E] text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer"
            >
              Simpan Ekspedisi
            </button>
          </div>
        </div>
      )}

      {/* MODAL 5: Info Pembayaran & Upload Bukti Transfer */}
      {isUploadProofOpen && (
        <div
          onClick={() => {
            setIsUploadProofOpen(false);
            setUploadSuccess(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-stone-200 animate-in zoom-in-95 max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-stone-200/80 bg-stone-50/70 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">
                  {proofTitle || 'Pembayaran Tagihan PO'}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  No. Pesanan:{' '}
                  <span className="font-mono font-semibold text-stone-700">
                    {order?.orderNo || order?.invoice || orderInvoice || order?.id || '-'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsUploadProofOpen(false);
                  setUploadSuccess(false);
                }}
                className="w-8 h-8 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 flex items-center justify-center transition cursor-pointer"
                title="Tutup (Klik luar / Esc)"
                aria-label="Tutup"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-5 sm:p-6 space-y-4 flex-1">
              {uploadSuccess ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckIcon className="w-7 h-7" />
                  </div>
                  <h4 className="text-base font-bold text-stone-900">Pembayaran Berhasil Diproses</h4>
                  <p className="text-xs text-stone-600 max-w-xs mx-auto leading-relaxed">
                    {payMethod === 'deposit'
                      ? 'Tagihan telah dipotong dari saldo deposit dan pesanan otomatis berstatus Lunas.'
                      : 'Data bukti transfer telah dikirim ke Admin Finance untuk verifikasi mutasi rekening.'}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsUploadProofOpen(false);
                        setUploadSuccess(false);
                      }}
                      className="bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold px-6 py-2.5 rounded-lg transition cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 1. Ringkasan Tagihan */}
                  <div className="bg-stone-50/80 border border-stone-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between pb-2.5 border-b border-stone-200/70 gap-3">
                      <div>
                        <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
                          Tagihan Tahap Ini
                        </span>
                        <span className="text-lg font-extrabold text-[#6B1416] whitespace-nowrap tabular-nums">
                          {formatRupiah(totalTagihanTahap)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] font-medium text-stone-500 block">
                          Saldo Deposit Anda
                        </span>
                        <span className="text-xs font-bold text-emerald-700 font-mono whitespace-nowrap tabular-nums">
                          {userBalanceFormatted}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-stone-600">
                      <div className="flex justify-between gap-2">
                        <span>Total Pesanan:</span>
                        <span className="font-semibold text-stone-800 whitespace-nowrap tabular-nums">
                          {formatRupiah(totalItemsPrice)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Nominal Terbayar:</span>
                        <span className="font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                          {formatRupiah(nominalTerbayar)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Sisa Tagihan PO:</span>
                        <span className="font-semibold text-stone-800 whitespace-nowrap tabular-nums">
                          {formatRupiah(sisaPembayaran)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Tahap:</span>
                        <span className="font-semibold text-stone-800">
                          {proofStage?.displayName
                            || (proofStage?.type === 'dp'
                              ? 'DP'
                              : proofStage?.type === 'pelunasan'
                              ? 'Pelunasan + Ongkir'
                              : proofStage
                              ? `DP ${proofStage.sequence || 2}`
                              : (proofTitle || '').toLowerCase().includes('pelunasan')
                              ? 'Pelunasan + Ongkir'
                              : (proofTitle || '').toLowerCase().includes('cicilan')
                              ? 'DP 2'
                              : 'DP')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Pilihan Metode Pembayaran */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-stone-800">
                      Pilih Metode Pembayaran :
                    </label>
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                      {/* Opsi 1: Saldo Deposit */}
                      <button
                        type="button"
                        onClick={() => setPayMethod('deposit')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          payMethod === 'deposit'
                            ? 'bg-emerald-50/70 border-emerald-600 ring-1 ring-emerald-600'
                            : 'bg-white border-stone-200 hover:border-stone-300 hover:bg-stone-50/60'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            payMethod === 'deposit' ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          <WalletIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 leading-tight">Saldo Deposit</p>
                          <p className="text-[11px] text-emerald-700 font-semibold font-mono truncate">
                            {userBalanceFormatted}
                          </p>
                        </div>
                      </button>

                      {/* Opsi 2: Transfer Bank */}
                      <button
                        type="button"
                        onClick={() => setPayMethod('transfer')}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                          payMethod === 'transfer'
                            ? 'bg-[#6B1416]/5 border-[#6B1416] ring-1 ring-[#6B1416]'
                            : 'bg-white border-stone-200 hover:border-stone-300 hover:bg-stone-50/60'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            payMethod === 'transfer' ? 'bg-[#6B1416] text-white' : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          <CreditCardIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 leading-tight">Transfer Bank</p>
                          <p className="text-[11px] text-stone-500 truncate">
                            BCA, Mandiri, BSI
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* 3. Detail Konten Berdasarkan Metode */}
                  {payMethod === 'deposit' ? (
                    /* OPSI A: SALDO DEPOSIT */
                    <div className="bg-stone-50/60 border border-stone-200 rounded-xl p-4 space-y-3.5">
                      <div className="flex items-start gap-2.5">
                        <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                          <CheckIcon className="w-3 h-3" />
                        </div>
                        <div className="text-xs">
                          <h5 className="font-bold text-stone-900">Pembayaran Instan Otomatis</h5>
                          <p className="text-stone-500 text-[11px] leading-relaxed mt-0.5">
                            Tagihan pesanan akan langsung terverifikasi seketika dan saldo deposit Anda berkurang secara otomatis tanpa perlu unggah struk manual.
                          </p>
                        </div>
                      </div>

                      <div className="bg-white border border-stone-200 rounded-lg p-3 space-y-1.5 text-xs">
                        <div className="flex justify-between items-center gap-2 text-stone-600">
                          <span>Tagihan yang dibayar:</span>
                          <span className="font-bold text-[#6B1416] whitespace-nowrap tabular-nums">
                            {formatRupiah(totalTagihanTahap)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center gap-2 text-stone-600">
                          <span>Saldo Deposit saat ini:</span>
                          <span className="font-bold text-emerald-700 font-mono whitespace-nowrap tabular-nums">
                            {userBalanceFormatted}
                          </span>
                        </div>
                        <div className="border-t border-stone-100 pt-1.5 flex justify-between items-center gap-2">
                          <span className="font-medium text-stone-700">Sisa saldo setelah bayar:</span>
                          <span
                            className={`font-bold font-mono whitespace-nowrap tabular-nums ${
                              userBalance >= totalTagihanTahap ? 'text-stone-900' : 'text-rose-600'
                            }`}
                          >
                            {formatRupiah(Math.max(0, userBalance - totalTagihanTahap))}
                          </span>
                        </div>
                      </div>

                      {userBalance < totalTagihanTahap ? (
                        <div className="space-y-3">
                          <div className="bg-rose-50/70 border border-rose-200 text-rose-800 text-xs p-3 rounded-lg flex items-start gap-2.5">
                            <AlertTriangleIcon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold block">Saldo Deposit Tidak Mencukupi</span>
                              <span className="text-[11px] text-rose-700">
                                Kurang <span className="font-semibold whitespace-nowrap tabular-nums">{formatRupiah(Math.max(0, totalTagihanTahap - userBalance))}</span> untuk menyelesaikan tagihan ini. Anda dapat melakukan Top Up deposit atau membayar lewat transfer bank manual.
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setIsUploadProofOpen(false);
                                setUploadSuccess(false);
                              }}
                              className="px-4 py-2 text-xs font-semibold text-stone-600 hover:text-stone-800 hover:bg-stone-100 border border-stone-300 rounded-lg transition cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={() => setPayMethod('transfer')}
                              className="px-4 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg transition cursor-pointer shadow-2xs"
                            >
                              Gunakan Transfer Bank
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsUploadProofOpen(false);
                                if (onSelectTab) onSelectTab('deposit');
                              }}
                              className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition cursor-pointer shadow-2xs"
                            >
                              + Top Up Deposit
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsUploadProofOpen(false);
                              setUploadSuccess(false);
                            }}
                            className="px-4 py-2 text-xs font-semibold text-stone-600 hover:text-stone-800 hover:bg-stone-100 border border-stone-300 rounded-lg transition cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={handlePayWithDepositSubmit}
                            className="px-5 py-2 text-xs font-bold text-white bg-[#6B1416] hover:bg-[#520C0E] rounded-lg transition cursor-pointer shadow-2xs flex items-center gap-1.5"
                          >
                            <span className="whitespace-nowrap">Bayar Sekarang ({formatRupiah(totalTagihanTahap)})</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* OPSI B: TRANSFER BANK MANUAL */
                    <form onSubmit={handleUploadProofSubmit} className="space-y-4 text-xs">
                      {/* Daftar Rekening Resmi Distributor */}
                      <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <CreditCardIcon className="w-3.5 h-3.5 text-stone-600" />
                            <span className="font-bold text-stone-800 text-xs">Rekening Resmi Afatharshop</span>
                          </div>
                          <span className="text-[10px] text-stone-500 font-medium bg-white px-2 py-0.5 rounded border border-stone-200">
                            a.n {bankAccountsList[0]?.holder || 'CV AFATHARSHOP DISTRIBUTOR'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {bankAccountsList.map((acc) => (
                            <div
                              key={acc.id}
                              className="flex items-center justify-between bg-white border border-stone-200 px-3 py-2 rounded-lg hover:border-stone-300 transition"
                            >
                              <div className="truncate mr-2">
                                <span className="font-bold text-stone-700">{acc.bank}</span>
                                <span className="font-mono text-stone-900 font-semibold block text-xs">
                                  {acc.accountNo}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyRekening(acc.accountNo, acc.bank)}
                                title={`Salin No Rekening ${acc.bank}`}
                                className="text-stone-400 hover:text-[#6B1416] p-1.5 rounded-md hover:bg-stone-100 cursor-pointer transition shrink-0"
                              >
                                <CopyIcon className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>

                        {copyFeedback && (
                          <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium animate-in fade-in flex items-center gap-1.5">
                            <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{copyFeedback}</span>
                          </div>
                        )}
                      </div>

                      {/* Area Upload File Struk */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-stone-800">
                          Unggah Bukti Struk / Transfer <span className="text-rose-600">*</span>
                        </label>
                        <div
                          onClick={() => proofFileRef.current?.click()}
                          className="border-2 border-dashed border-stone-300 hover:border-stone-400 rounded-xl p-4 sm:p-5 flex flex-col items-center justify-center bg-white hover:bg-stone-50/80 cursor-pointer transition text-center"
                        >
                          {proofImage ? (
                            <div className="flex items-center gap-3 text-left">
                              <img
                                src={proofImage}
                                alt="Bukti Transfer"
                                className="w-16 h-16 object-cover rounded-lg border border-stone-200 shadow-2xs shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-stone-900 text-xs truncate max-w-[220px]">
                                  {proofFileName || 'bukti_transfer.jpg'}
                                </p>
                                <p className="text-[11px] text-[#6B1416] font-medium mt-0.5">
                                  Klik untuk mengganti foto bukti
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1.5 text-stone-500 py-1">
                              <div className="w-9 h-9 rounded-full bg-stone-100 flex items-center justify-center text-stone-600">
                                <CameraIcon className="w-4 h-4" />
                              </div>
                              <span className="text-xs font-semibold text-stone-800">
                                Klik untuk memilih foto bukti transfer
                              </span>
                              <span className="text-[11px] text-stone-400">
                                Format JPG, PNG, atau WebP (Maks. 5 MB)
                              </span>
                            </div>
                          )}
                        </div>
                        <input
                          type="file"
                          ref={proofFileRef}
                          onChange={handleProofImageChange}
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="hidden"
                        />
                      </div>

                      {/* Form Fields: Nominal, Rekening Bank Tujuan, Catatan */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="flex items-center justify-between text-xs font-bold text-stone-800">
                            <span>Jumlah Transfer (Rp) <span className="text-rose-600">*</span></span>
                            <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Terkunci
                            </span>
                          </label>
                          <input
                            type="number"
                            value={proofAmount}
                            readOnly
                            placeholder="Contoh: 150000"
                            className="w-full bg-stone-100 border border-stone-300 rounded-lg px-3 py-2 text-stone-700 font-bold text-xs cursor-not-allowed focus:outline-none"
                            required
                          />
                          <p className="text-[10px] text-stone-500">
                            Nominal dikunci otomatis sesuai persentase termin pembayaran.
                          </p>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-bold text-stone-800">
                            Bank Tujuan <span className="text-rose-600">*</span>
                          </label>
                          <select
                            value={proofBank}
                            onChange={(e) => setProofBank(e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-3 py-2 text-stone-800 font-medium text-xs focus:ring-1 focus:ring-[#6B1416] focus:border-[#6B1416] focus:outline-none cursor-pointer"
                            required
                          >
                            <option value="">-- Pilih Bank --</option>
                            {bankAccountsList.map((b) => (
                              <option key={b.id} value={`${b.bank} : ${b.accountNo} (a.n ${b.holder})`}>
                                {b.bank} : {b.accountNo} (a.n {b.holder})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-stone-800">
                          Catatan Tambahan <span className="text-stone-400 font-normal">(opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={proofNote}
                          onChange={(e) => setProofNote(e.target.value)}
                          placeholder="Contoh: Transfer via BCA Mobile an Budi"
                          className="w-full bg-white border border-stone-300 rounded-lg px-3 py-2 text-stone-800 text-xs focus:ring-1 focus:ring-[#6B1416] focus:border-[#6B1416] focus:outline-none"
                        />
                      </div>

                      {/* Modal Footer Actions */}
                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100">
                        <button
                          type="button"
                          onClick={() => {
                            setIsUploadProofOpen(false);
                            setUploadSuccess(false);
                          }}
                          className="px-4 py-2 text-xs font-semibold text-stone-600 hover:text-stone-800 hover:bg-stone-100 border border-stone-300 rounded-lg transition cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2 text-xs font-bold text-white bg-[#6B1416] hover:bg-[#520C0E] rounded-lg transition cursor-pointer shadow-2xs"
                        >
                          Kirim Bukti Pembayaran
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW BUKTI TRANSFER */}
      {previewProof && (
        <div
          onClick={() => setPreviewProof(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-sm sm:max-w-md w-full p-6 shadow-2xl border border-stone-200 animate-in zoom-in-95 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <div
                  className={`w-2.5 h-2.5 rounded-full ${
                    previewProof.status === 'Lunas' ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <h3 className="font-bold text-sm text-stone-900">
                  {previewProof.status === 'Lunas'
                    ? 'Bukti Transfer Valid (ACC Admin)'
                    : 'Bukti Transfer Terkirim'}
                </h3>
              </div>
              <button
                onClick={() => setPreviewProof(null)}
                className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center cursor-pointer transition font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="w-full h-56 bg-stone-100 rounded-xl overflow-hidden border border-stone-200 flex items-center justify-center">
                {previewProof.image ? (
                  <img
                    src={mediaUrl(previewProof.image)}
                    alt="Bukti Transfer"
                    className="w-full h-full object-contain bg-black/5"
                  />
                ) : (
                  <span className="text-stone-400">Tidak ada gambar</span>
                )}
              </div>

              <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-stone-500">Termin:</span>
                  <span className="font-bold text-stone-800">{previewProof.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Nominal:</span>
                  <span className="font-bold text-[#6B1416] whitespace-nowrap tabular-nums">
                    {formatRupiah(previewProof.nominal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Bank Tujuan:</span>
                  <span className="text-stone-700">
                    {previewProof.bank || 'BCA (Afathar Niaga Indonesia)'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-stone-200/60">
                  <span className="text-stone-500">Status Validasi:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                      previewProof.status === 'Lunas'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {previewProof.status === 'Lunas'
                      ? 'Disetujui Admin Finance'
                      : 'Menunggu ACC Admin'}
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setPreviewProof(null)}
              className="w-full py-2 bg-stone-900 hover:bg-black text-white text-xs font-bold rounded-xl transition cursor-pointer"
            >
              Tutup Preview Bukti
            </button>
          </div>
        </div>
      )}

      {/* MODAL 6: Official Printable Invoice (Matches media_1793008189307_59e1977d.png) */}
      <InvoiceModal
        isOpen={isInvoiceModalOpen}
        onClose={() => setIsInvoiceModalOpen(false)}
        order={{
          ...order,
          items,
          subtotal: totalItemsPrice,
          total: (totalItemsPrice || 0) + (hasOngkir ? (Number(ongkirAmount) || 0) : 0),
          dpNominal,
          dpPct,
          pelunasanNominal,
          recipientName: buyerName,
          recipientPhone: order?.phone || '',
          recipientAddress: buyerAddress
        }}
        bankAccounts={adminBankAccounts}
      />

    </div>
  );
}
