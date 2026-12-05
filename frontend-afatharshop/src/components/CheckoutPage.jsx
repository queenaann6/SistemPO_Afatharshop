import React, { useEffect, useMemo, useState } from 'react';
import {
  HomeIcon,
  ChevronRightIcon,
  XIcon,
  CheckIcon,
  TruckIcon,
  PencilIcon,
  PlusIcon
} from './Icons';
import AddressFormModal from './AddressFormModal';
import { getStoredAddresses, pushAddressBookItem, saveStoredAddresses, syncAddressBookFromApi } from './dashboard/mitra/mitraAddressBook';
import { dpPercentFor } from '../utils/terminScheme';
import { formatRupiah } from '../utils/formatRupiah';
import { dbId } from '../services/adapters';
import { tokenStore } from '../services/api';

export default function CheckoutPage({
  checkoutItems = [],
  currentUser,
  onNavigateHome,
  onNavigateCart,
  onCompleteOrder,
  adminCouriers = []
}) {
  // Hanya gunakan item yang benar-benar dikirim dari keranjang / Buy Now
  const items = Array.isArray(checkoutItems) ? checkoutItems : [];

  // Address List (Synchronizes with Mitra Address Book)
  const [addresses, setAddresses] = useState(() => getStoredAddresses());

  // Selected address
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    const list = getStoredAddresses();
    const primary = list.find((a) => a.isPrimary || a.isDefault);
    return primary ? primary.id : (list[0]?.id || null);
  });

  useEffect(() => {
    if (!tokenStore.get()) return;
    let active = true;
    syncAddressBookFromApi().then((book) => {
      if (!active || !Array.isArray(book) || !book.length) return;
      setAddresses(book);
      setSelectedAddressId((prevId) => {
        if (book.some((a) => String(a.id) === String(prevId) || String(a.backendId) === String(prevId))) {
          return prevId;
        }
        const primary = book.find((a) => a.isPrimary || a.isDefault);
        return primary ? primary.id : book[0].id;
      });
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const activeAddress =
    addresses.find((a) => String(a.id) === String(selectedAddressId) || String(a.backendId) === String(selectedAddressId)) ||
    addresses[0] ||
    {};

  // Options & Forms States
  const [aturSebelumKirim, setAturSebelumKirim] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState('');
  const [formError, setFormError] = useState('');

  // Dropship Info State
  const [isDropshipActive, setIsDropshipActive] = useState(false);
  const [dropshipInfo, setDropshipInfo] = useState({
    senderName: '',
    senderPhone: ''
  });
  const [isDropshipModalOpen, setIsDropshipModalOpen] = useState(false);
  const [tempDropship, setTempDropship] = useState({
    senderName: '',
    senderPhone: ''
  });

  // Modal Controls
  const [isSelectAddressOpen, setIsSelectAddressOpen] = useState(false);
  const [isAddressFormOpen, setIsAddressFormOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [isCourierModalOpen, setIsCourierModalOpen] = useState(false);
  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState(false);

  // Calculations
  const totalItemsPrice = items.reduce(
    (sum, item) =>
      sum + ((Number(item.price) || 0) + (Number(item.addon) || 0)) * (Number(item.qty) || 1),
    0
  );
  const totalWeight = items.reduce(
    (sum, item) => sum + (Number(item.weight) || 0.5) * (Number(item.qty) || 1),
    0
  );
  const platformFee = 0;
  const shippingFee = 0; // Pre-Order: shipping calculated before dispatch
  const grandTotal = totalItemsPrice + platformFee + shippingFee;

  // Open Add Address Modal
  const handleOpenAddAddress = () => {
    setEditingAddress(null);
    setIsAddressFormOpen(true);
  };

  // Open Edit Address Modal
  const handleOpenEditAddress = (addr) => {
    setEditingAddress(addr);
    setIsAddressFormOpen(true);
  };

  // Save Address Handler (Saves & Persists)
  const handleSaveAddressItem = async (savedAddr) => {
    const targetEditId = editingAddress?.backendId || editingAddress?.id || null;
    if (editingAddress) {
      setAddresses((prev) => {
        const next = prev.map((item) =>
          item.id === editingAddress.id ? { ...item, ...savedAddr } : item
        );
        saveStoredAddresses(next);
        return next;
      });
    } else {
      const isFirst = addresses.length === 0;
      const newAddress = {
        ...savedAddr,
        isPrimary: isFirst,
        isDefault: isFirst
      };
      setAddresses((prev) => {
        const next = [newAddress, ...prev];
        saveStoredAddresses(next);
        return next;
      });
      setSelectedAddressId(newAddress.id);
    }
    setIsAddressFormOpen(false);
    try {
      const book = await pushAddressBookItem(savedAddr, targetEditId);
      if (Array.isArray(book) && book.length) {
        setAddresses(book);
        const matched = book.find(
          (a) =>
            (targetEditId && (String(a.id) === String(targetEditId) || String(a.backendId) === String(targetEditId))) ||
            (a.recipient === savedAddr.name && a.street === savedAddr.address)
        );
        if (matched) setSelectedAddressId(matched.id);
      }
    } catch {
      /* ignore local fallback error */
    }
  };

  // Open Dropship Modal
  const handleOpenDropshipModal = () => {
    setTempDropship(dropshipInfo);
    setIsDropshipModalOpen(true);
  };

  // Save Dropship
  const handleSaveDropship = () => {
    if (tempDropship.senderName) {
      setIsDropshipActive(true);
      setDropshipInfo(tempDropship);
    } else {
      setIsDropshipActive(false);
    }
    setIsDropshipModalOpen(false);
  };

  // Confirm and Create Order
  const handleConfirmOrder = async () => {
    if (!items || items.length === 0) return;
    if (!aturSebelumKirim && (!activeAddress?.name || !activeAddress?.address)) {
      setFormError('Alamat pengiriman belum lengkap. Tambahkan alamat terlebih dahulu.');
      return;
    }
    setFormError('');
    setIsSummaryModalOpen(false);

    // Ensure locally-created address gets persisted to backend so address_id is valid (avoids HTTP 422)
    let resolvedAddress = aturSebelumKirim ? {} : activeAddress;
    if (!aturSebelumKirim && !resolvedAddress.backendId && tokenStore.get()) {
      try {
        const syncedBook = await pushAddressBookItem(resolvedAddress);
        if (Array.isArray(syncedBook) && syncedBook.length) {
          setAddresses(syncedBook);
          const matched = syncedBook.find(
            (a) =>
              a.street === (resolvedAddress.street || resolvedAddress.address) &&
              a.recipient === (resolvedAddress.recipient || resolvedAddress.name)
          ) || syncedBook[0];
          if (matched) {
            resolvedAddress = matched;
            setSelectedAddressId(matched.id);
          }
        }
      } catch {
        /* fallback to null backend addressId if sync failed */
      }
    }

    const firstItem = items[0] || {};
    const schemeDpPct = dpPercentFor(firstItem);
    const addonNominal = items.reduce(
      (sum, it) => sum + (Number(it.addon) || 0) * (Number(it.qty) || 1),
      0
    );
    const feeMitraNominal = items.reduce(
      (sum, it) => sum + (Number(it.feeNominal) || 0) * (Number(it.qty) || 1),
      0
    );
    const brandDiscountNominal = items.reduce(
      (sum, it) => sum + (Number(it.brandDiscountNominal) || 0),
      0
    );
    const feeCompanyNominal = Math.max(0, brandDiscountNominal - feeMitraNominal);

    const now = new Date();
    const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const newOrderData = {
      orderNo: `INV-${stamp}-${String(Date.now()).slice(-6)}`,
      brand: items[0]?.brand || '',
      date: new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
      status: 'Menunggu ACC Admin',
      marketingStatus: 'Menunggu ACC',
      statusColor: 'bg-amber-100 text-amber-800',
      total: grandTotal,
      isClosedPO: false,
      closeDate: firstItem.closeDate || firstItem.tutupPO || '-',
      dpPct: schemeDpPct,
      paymentStages: firstItem.paymentStages || null,
      pelunasanDueDate: firstItem.pelunasanDueDate || '',
      addonNominal,
      feeMitraNominal,
      brandDiscountNominal,
      feeCompanyNominal,
      recipientName: aturSebelumKirim ? '' : resolvedAddress.name,
      recipientPhone: aturSebelumKirim ? '' : (resolvedAddress.phoneDisplay || `(+62) ${resolvedAddress.phone}`),
      recipientAddress: aturSebelumKirim ? '' : resolvedAddress.address,
      recipientCity: aturSebelumKirim ? '' : (resolvedAddress.city || ''),
      addressId: aturSebelumKirim ? null : (resolvedAddress.backendId || null),
      courier: aturSebelumKirim
        ? 'Ditentukan Sebelum Pengiriman'
        : (selectedCourier || 'Ditentukan Sebelum Pengiriman'),
      aturSebelumKirim,
      shippingCost: 0,
      shippingFee: 0,
      ongkir: 0,
      isDropshipActive: aturSebelumKirim ? false : isDropshipActive,
      dropshipInfo: aturSebelumKirim ? { senderName: '', senderPhone: '' } : dropshipInfo,
      items: items.map((it, idx) => {
        const qtyItem = Number(it.qty) || 1;
        const priceItem = Number(it.price) || 0;
        const addonItem = Number(it.addon) || 0;
        const feeItem = Number(it.feeNominal) || 0;
        const brandDiscItem = Number(it.brandDiscountNominal) || 0;
        return {
          id: it.id || idx + 1,
          productId: dbId(it) || null,
          variantId:
            it.variantId ??
            it.variants?.find(
              (v) =>
                (!it.selectedModel || String(v.model || '').toLowerCase() === String(it.selectedModel || '').toLowerCase()) &&
                (!it.selectedColor || String(v.color || '').toLowerCase() === String(it.selectedColor || '').toLowerCase()) &&
                (!it.selectedSize || String(v.size || '').toLowerCase() === String(it.selectedSize || '').toLowerCase())
            )?.id ??
            it.variants?.[0]?.id ??
            (Number.isInteger(Number(it.id)) ? Number(it.id) : null),
          title: it.title || 'PRE-ORDER ITEM',
          brand: it.brand || '',
          variant: it.variant || [it.selectedColor, it.selectedModel, it.selectedSize].filter(Boolean).join('/') || 'All Varian',
          color: it.color || it.selectedColor || 'Default',
          model: it.selectedModel || '',
          size: it.selectedSize || '',
          price: priceItem,
          basePrice: Number(it.basePrice) || priceItem + feeItem,
          qty: qtyItem,
          discountPct: 0,
          discountNominal: feeItem * qtyItem,
          feeNominal: feeItem,
          feeMitraNominal: feeItem * qtyItem,
          brandDiscountNominal: brandDiscItem,
          feeCompanyNominal: Math.max(0, brandDiscItem - feeItem * qtyItem),
          addon: addonItem,
          addonTotal: addonItem * qtyItem,
          subtotal: (priceItem + addonItem) * qtyItem,
          dueDate: it.pelunasanDueDate || '',
          image: it.image
        };
      })
    };

    if (onCompleteOrder) {
      onCompleteOrder(newOrderData);
    }
  };

  const isAdmin = useMemo(() => {
    const r = String(currentUser?.roleId || currentUser?.role || '').toLowerCase();
    return ['marketing', 'purchasing', 'finance', 'owner', 'admin', 'superadmin'].includes(r);
  }, [currentUser]);

  if (isAdmin) {
    return (
      <div className="min-h-screen bg-[#faeae5] py-12 px-4 antialiased flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200/90 shadow-xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-[#6B1416] text-xl font-bold font-serif">
            !
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-stone-900 font-serif">
              Halaman Khusus Mitra
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Akun Admin/Staff internal tidak melakukan checkout langsung di etalase toko. Untuk membuatkan pesanan atas nama mitra, silakan gunakan menu <strong>Input Pesanan Manual</strong> di Dashboard Purchasing.
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer"
            >
              Kembali ke Toko
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  localStorage.setItem('afathar_current_page', 'marketing_dashboard');
                  window.location.reload();
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-[#6B1416] hover:bg-[#520C0E] text-white text-xs font-bold transition cursor-pointer shadow-sm"
            >
              Ke Dashboard Purchasing
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div className="min-h-screen bg-[#faeae5] py-12 px-4 antialiased flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200/90 shadow-sm p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mx-auto text-stone-400">
            <TruckIcon className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold text-stone-900">Item Checkout Kosong</h2>
          <p className="text-xs text-stone-500 leading-relaxed">
            Tidak ada produk yang dipilih untuk proses checkout. Silakan pilih produk dari katalog atau keranjang belanja terlebih dahulu.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateCart}
              className="px-4 py-2.5 text-xs font-semibold rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 transition cursor-pointer"
            >
              Buka Keranjang
            </button>
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#6B1416] text-white hover:bg-[#520C0E] transition cursor-pointer"
            >
              Jelajahi Katalog
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faeae5] py-6 sm:py-8 antialiased">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        
        {/* Breadcrumb Navigation */}
        <div className="flex items-center gap-1.5 text-xs text-stone-600">
          <button
            onClick={onNavigateHome}
            className="hover:text-[#6B1416] transition cursor-pointer"
          >
            Beranda
          </button>
          <ChevronRightIcon className="w-3 h-3 text-stone-400" />
          <button
            onClick={onNavigateCart}
            className="hover:text-[#6B1416] transition cursor-pointer"
          >
            Keranjang
          </button>
          <ChevronRightIcon className="w-3 h-3 text-stone-400" />
          <span className="font-semibold text-stone-900">Checkout Pre-Order</span>
        </div>

        {/* 2-Column Checkout Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT COLUMN: Shipping Address & Products (8 Cols) */}
          <div className="lg:col-span-8 space-y-4">
            
            {/* CARD 1: Alamat Pengiriman */}
            <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              
              {/* Header */}
              <div className="flex items-center gap-2 pb-3 border-b border-stone-100">
                <HomeIcon className="w-4 h-4 text-stone-800" />
                <h2 className="text-sm font-bold text-stone-900">Alamat Pengiriman</h2>
              </div>

              {/* Checkbox: Atur Sebelum Pengiriman */}
              <label
                className={`flex items-start gap-3 p-3.5 rounded-xl border transition cursor-pointer ${
                  aturSebelumKirim
                    ? 'bg-amber-50/70 border-amber-300'
                    : 'bg-stone-50/60 border-stone-200 hover:border-stone-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={aturSebelumKirim}
                  onChange={(e) => {
                    setFormError('');
                    setAturSebelumKirim(e.target.checked);
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-stone-300 text-stone-900 focus:ring-stone-800 cursor-pointer shrink-0"
                />
                <div className="space-y-0.5 text-left">
                  <span className="block text-xs font-bold text-stone-900">
                    Atur Sebelum Pengiriman
                  </span>
                  <span className="block text-[11px] text-stone-500 leading-relaxed italic">
                    Centang jika alamat &amp; ongkos kirim ingin diatur nanti sebelum barang dikirim. Ongkir tidak dihitung sekarang (ditagih menyusul).
                  </span>
                </div>
              </label>

              {/* Active Address Display */}
              <div
                onClick={() => {
                  if (aturSebelumKirim) return;
                  setFormError('');
                  setIsSelectAddressOpen(true);
                }}
                aria-disabled={aturSebelumKirim}
                className={`group p-3 rounded-lg border transition flex items-start justify-between gap-3 ${
                  aturSebelumKirim
                    ? 'border-stone-200 bg-stone-100/70 opacity-50 pointer-events-none select-none cursor-not-allowed'
                    : 'border-transparent hover:border-stone-200 hover:bg-stone-50/60 cursor-pointer'
                }`}
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-stone-900">
                      {activeAddress.name || 'Belum ada alamat tersimpan'}
                    </span>
                    <span className="text-stone-500 font-medium">
                      {activeAddress.phoneDisplay}
                    </span>
                    {activeAddress.isPrimary && (
                      <span className="bg-stone-900 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                        Utama
                      </span>
                    )}
                  </div>
                  <p className="text-stone-600 leading-relaxed text-[11.5px]">
                    {activeAddress.address || 'Tambahkan alamat pengiriman sebelum membuat pesanan.'}
                  </p>
                </div>

                <div className="transition pt-1 text-stone-400 group-hover:text-stone-800">
                  <ChevronRightIcon className="w-4 h-4" />
                </div>
              </div>

              {/* Dropship Notice if Active */}
              {isDropshipActive && dropshipInfo.senderName && (
                <div
                  className={`bg-purple-50 border border-purple-200 rounded-lg p-2.5 text-xs text-purple-900 flex items-center justify-between transition ${
                    aturSebelumKirim ? 'opacity-50 pointer-events-none select-none' : ''
                  }`}
                >
                  <div>
                    <span className="font-bold">Pengirim Dropship:</span>{' '}
                    {dropshipInfo.senderName} ({dropshipInfo.senderPhone})
                  </div>
                  <button
                    type="button"
                    disabled={aturSebelumKirim}
                    onClick={handleOpenDropshipModal}
                    className="text-[11px] font-bold underline hover:text-purple-950 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Ubah
                  </button>
                </div>
              )}

              {/* Action Buttons: Dropship & Ubah Alamat */}
              <div className="space-y-2 pt-1">
                <div>
                  <button
                    type="button"
                    disabled={aturSebelumKirim}
                    onClick={handleOpenDropshipModal}
                    className={`text-xs font-semibold px-4 py-2 rounded-lg transition shadow-xs ${
                      aturSebelumKirim
                        ? 'bg-stone-300 text-stone-500 opacity-60 cursor-not-allowed'
                        : 'bg-[#1c1917] hover:bg-black text-white cursor-pointer'
                    }`}
                  >
                    {isDropshipActive
                      ? '✓ Edit Informasi Pengirim (Dropship)'
                      : 'Tambah Informasi Pengirim (Dropship)'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={aturSebelumKirim}
                  onClick={() => {
                    if (aturSebelumKirim) return;
                    setFormError('');
                    setIsSelectAddressOpen(true);
                  }}
                  className={`w-full py-2.5 px-4 rounded-lg border text-xs font-semibold transition text-center ${
                    aturSebelumKirim
                      ? 'border-stone-200 bg-stone-100 text-stone-400 opacity-60 cursor-not-allowed'
                      : 'border-stone-300 text-stone-700 hover:bg-stone-50 cursor-pointer'
                  }`}
                >
                  + Ubah Alamat Pengiriman
                </button>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-stone-300 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-stone-500">
                      Ekspedisi (opsional)
                    </p>
                    <p className="text-xs font-semibold text-stone-900 truncate">
                      {aturSebelumKirim
                        ? 'Diatur sebelum pengiriman'
                        : (selectedCourier || 'Diinput admin saat ongkir')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={aturSebelumKirim}
                    onClick={() => setIsCourierModalOpen(true)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                      aturSebelumKirim
                        ? 'border-stone-200 bg-stone-100 text-stone-400 cursor-not-allowed'
                        : 'border-stone-800 text-stone-900 hover:bg-stone-50 cursor-pointer'
                    }`}
                  >
                    {selectedCourier ? 'Ganti' : 'Pilih Ekspedisi'}
                  </button>
                </div>
              </div>

            </div>

            {/* CARD 2: Store & Product Item */}
            <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              
              {/* Store Identity (Logo + Brand + Distributor Resmi) */}
              <div className="flex items-center gap-2.5 pb-3 border-b border-stone-100">
                <div className="w-7 h-7 rounded-full overflow-hidden border border-[#F0C973] bg-white shadow-2xs shrink-0 flex items-center justify-center">
                  <img src="/logo.jpg" alt="Afatharshop" className="w-full h-full object-cover" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-stone-900">Afatharshop</span>
                  <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[9.5px] font-bold px-1.5 py-0.5 rounded tracking-wide uppercase">
                    Distributor Resmi
                  </span>
                </div>
              </div>

              {/* Product Rows */}
              <div className="divide-y divide-stone-100">
                {items.map((item, idx) => (
                  <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex items-start gap-3.5">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg border border-stone-200 overflow-hidden bg-stone-50 shrink-0">
                        <img
                          src={
                            item.image ||
                            'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=400&q=80'
                          }
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <h3 className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                          {item.title}
                        </h3>
                        <p className="text-[11px] text-stone-500">
                          Variasi: {item.variant || item.selectedModel || 'All'}
                        </p>
                        {item.color && (
                          <p className="text-[11px] text-stone-500">
                            Warna: {item.color || item.selectedColor}
                          </p>
                        )}
                        <p className="text-xs font-bold text-stone-900 pt-1 whitespace-nowrap tabular-nums">
                          {formatRupiah(item.price)}
                          {Number(item.addon) > 0 && (
                            <span className="ml-1 text-[10px] font-semibold text-amber-700 whitespace-nowrap">
                              + {formatRupiah(Number(item.addon))} tambahan
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="text-[11px] text-stone-500 font-medium">
                      Total: {item.qty || 1} ({((item.qty || 1) * 0.999).toFixed(3)} kg)
                    </div>
                  </div>
                ))}
              </div>

            </div>

          </div>

          {/* RIGHT COLUMN: Order Summary (4 Cols) */}
          <div className="lg:col-span-4">
            <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs p-5 sm:p-6 space-y-4 sticky top-24">
              
              <h2 className="text-sm font-bold text-stone-900 pb-2 border-b border-stone-100">
                Detail Pesanan
              </h2>

              <div className="space-y-2.5 text-xs text-stone-600">
                <div className="flex justify-between items-center gap-2">
                  <span>Total Harga Barang</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">
                    {formatRupiah(totalItemsPrice)}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Biaya Platform</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">Rp 0</span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Total Ongkos Kirim</span>
                  <span className="font-semibold text-stone-900 flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                    Rp 0
                    <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.5 rounded font-semibold">
                      Diinput Admin
                    </span>
                  </span>
                </div>

                <div className="flex justify-between items-center text-stone-400">
                  <span>Voucher</span>
                  <span>-</span>
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex justify-between items-center gap-2">
                <span className="font-bold text-stone-900 text-xs sm:text-sm">Total</span>
                <span className="font-bold text-base text-stone-900 whitespace-nowrap tabular-nums">
                  {formatRupiah(grandTotal)}
                </span>
              </div>

              {/* Buat Pesanan Button */}
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setIsSummaryModalOpen(true);
                }}
                className="w-full bg-[#1c1917] hover:bg-black text-white text-xs font-bold py-3 rounded-lg uppercase tracking-wider transition shadow-sm cursor-pointer"
              >
                Buat Pesanan
              </button>

              <div className="text-[10px] text-stone-400 text-center pt-1 leading-relaxed">
                Pre-Order distributor resmi • Invoice dan verifikasi otomatis diteruskan ke Admin Finance.
              </div>

            </div>
          </div>

        </div>

      </div>

      {/* ============================================================ */}
      {/* MODAL 1: PILIH ALAMAT   */}
      {/* ============================================================ */}
      {isSelectAddressOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-2xs animate-in fade-in">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95">
            
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HomeIcon className="w-4 h-4 text-stone-800" />
                <h3 className="text-sm font-bold text-stone-900">Pilih Alamat</h3>
              </div>
              <button
                onClick={() => setIsSelectAddressOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 hover:text-stone-900 transition cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* Tambah Alamat Baru Button */}
              <button
                type="button"
                onClick={handleOpenAddAddress}
                className="w-full py-2.5 px-4 border border-stone-300 rounded-lg text-xs font-semibold text-stone-800 hover:bg-stone-50 transition cursor-pointer text-center"
              >
                Tambah Alamat Baru
              </button>

              {/* Address Radio Items */}
              <div className="space-y-3">
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    onClick={() => setSelectedAddressId(addr.id)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex items-start gap-3 ${
                      selectedAddressId === addr.id
                        ? 'border-stone-800 bg-stone-50/50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    {/* Radio Button */}
                    <div className="pt-0.5">
                      <input
                        type="radio"
                        name="selectedAddress"
                        checked={selectedAddressId === addr.id}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="w-4 h-4 text-stone-900 focus:ring-stone-800"
                      />
                    </div>

                    {/* Address Content */}
                    <div className="flex-1 text-xs space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900">{addr.name}</span>
                        <span className="text-stone-500 font-medium">
                          {addr.phoneDisplay}
                        </span>
                        {addr.isPrimary && (
                          <span className="border border-stone-400 text-stone-800 text-[9px] font-bold px-1.5 py-0.5 rounded">
                            Utama
                          </span>
                        )}
                      </div>

                      <p className="text-stone-600 text-[11px] leading-relaxed">
                        {addr.address}
                      </p>

                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditAddress(addr);
                          }}
                          className="px-3 py-1 border border-stone-300 rounded text-[11px] font-semibold text-stone-700 hover:bg-stone-100 transition cursor-pointer"
                        >
                          Ubah
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-stone-100 bg-stone-50/60 flex justify-end">
              <button
                type="button"
                onClick={() => setIsSelectAddressOpen(false)}
                className="w-full py-2.5 px-6 border border-stone-300 rounded-lg text-xs font-bold text-stone-800 hover:bg-stone-100 transition cursor-pointer text-center"
              >
                Simpan
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: TAMBAH / UBAH ALAMAT BARU */}
      {/* ============================================================ */}
      <AddressFormModal
        isOpen={isAddressFormOpen}
        onClose={() => setIsAddressFormOpen(false)}
        onSave={handleSaveAddressItem}
        editingAddress={editingAddress}
        currentUser={currentUser}
      />

      {/* ============================================================ */}
      {/* MODAL 3: DROPSHIP INFO MODAL                                */}
      {/* ============================================================ */}
      {isDropshipModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-2xs animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95">
            
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                Informasi Pengirim (Dropship)
              </h3>
              <button
                onClick={() => setIsDropshipModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 hover:text-stone-900 transition cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="text-stone-700 font-medium">Nama Pengirim (Dropshipper)</label>
                <input
                  type="text"
                  value={tempDropship.senderName}
                  onChange={(e) =>
                    setTempDropship({ ...tempDropship, senderName: e.target.value })
                  }
                  placeholder="Contoh: Toko Berkah Hijab"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-stone-500 text-stone-900"
                />
              </div>

              <div className="space-y-1">
                <label className="text-stone-700 font-medium">Nomor Telepon Pengirim</label>
                <input
                  type="text"
                  value={tempDropship.senderPhone}
                  onChange={(e) =>
                    setTempDropship({ ...tempDropship, senderPhone: e.target.value })
                  }
                  placeholder="Contoh: 0812-3456-7890"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-stone-500 text-stone-900"
                />
              </div>
            </div>

            <div className="p-4 border-t border-stone-100 bg-stone-50/60 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDropshipInfo({ senderName: '', senderPhone: '' });
                  setIsDropshipActive(false);
                  setIsDropshipModalOpen(false);
                }}
                className="flex-1 py-2 border border-stone-300 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-100 transition cursor-pointer"
              >
                Hapus Dropship
              </button>
              <button
                type="button"
                onClick={handleSaveDropship}
                className="flex-1 py-2 bg-[#1c1917] hover:bg-black text-white rounded-lg text-xs font-bold transition cursor-pointer"
              >
                Simpan
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 4: PILIH EKSPEDISI / KURIR                            */}
      {/* ============================================================ */}
      {isCourierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-2xs animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95">
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TruckIcon className="w-4 h-4 text-stone-800" />
                <h3 className="text-sm font-bold text-stone-900">Pilih Jasa Pengiriman</h3>
              </div>
              <button
                onClick={() => setIsCourierModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 hover:text-stone-900 transition cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 text-xs">
              {(adminCouriers && adminCouriers.length > 0
                ? adminCouriers
                    .filter((c) => c.active !== false)
                    .map((c) => ({
                      name: c.name,
                      desc: c.note || 'Hitung Sebelum Pengiriman - Rp 0'
                    }))
                : [
                    { name: 'Reguler', desc: 'Hitung Sebelum Pengiriman - Rp 0' },
                    { name: 'JNE Trucking (JTR)', desc: 'Spesialis koli besar (10kg+)' },
                    { name: 'J&T Cargo', desc: 'Door-to-door cargo ekonomis' },
                    { name: 'Dakota Cargo', desc: 'Rekomendasi luar pulau Jawa' },
                    { name: 'Ambil Sendiri di Gudang Pusat', desc: 'Gratis ongkir gudang' }
                  ]
              ).map((courier) => (
                <div
                  key={courier.name}
                  onClick={() => {
                    setSelectedCourier(courier.name);
                    setIsCourierModalOpen(false);
                  }}
                  className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                    selectedCourier === courier.name
                      ? 'border-stone-800 bg-stone-50'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div>
                    <p className="font-bold text-stone-900">{courier.name}</p>
                    <p className="text-[11px] text-stone-500">{courier.desc}</p>
                  </div>
                  {selectedCourier === courier.name && (
                    <span className="text-stone-900 font-bold">✓</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 5: RINGKASAN PEMBAYARAN */}
      {/* ============================================================ */}
      {isSummaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-2xs animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95">
            
            {/* Header */}
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">Ringkasan Pembayaran</h3>
              <button
                onClick={() => setIsSummaryModalOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 hover:text-stone-900 transition cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
              <h4 className="text-xs font-bold text-stone-800">Detail Pesanan</h4>

              <div className="space-y-2.5 text-xs text-stone-600">
                <div className="flex justify-between items-center gap-2">
                  <span>Total Harga Barang</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">
                    {formatRupiah(totalItemsPrice)}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Biaya Platform</span>
                  <span className="font-semibold text-stone-900 whitespace-nowrap tabular-nums">Rp 0</span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Total Ongkos Kirim</span>
                  <span className="font-semibold text-stone-900 flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                    Rp 0
                    <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.5 rounded font-semibold">
                      Diinput Admin
                    </span>
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span>Ekspedisi</span>
                  <span className="font-semibold text-stone-900 text-right">
                    {aturSebelumKirim
                      ? 'Diatur sebelum pengiriman'
                      : (selectedCourier || 'Diinput admin saat ongkir')}
                  </span>
                </div>

                <div className="flex justify-between items-start gap-3">
                  <span className="shrink-0">Alamat</span>
                  <span className="font-semibold text-stone-900 text-right leading-relaxed">
                    {aturSebelumKirim
                      ? 'Diatur sebelum pengiriman (wajib diisi setelah barang Ready)'
                      : activeAddress.name
                        ? `${activeAddress.name} · ${activeAddress.address || '-'}`
                        : 'Belum ada alamat'}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex justify-between items-center gap-2">
                <span className="font-bold text-stone-900 text-xs sm:text-sm">Total</span>
                <span className="font-bold text-base text-stone-900 whitespace-nowrap tabular-nums">
                  {formatRupiah(grandTotal)}
                </span>
              </div>

              {formError && (
                <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                  {formError}
                </p>
              )}

              {/* Buat Pesanan Outline Button */}
              <button
                type="button"
                onClick={handleConfirmOrder}
                className="w-full py-2.5 px-4 rounded-lg border border-stone-800 text-stone-900 hover:bg-stone-50 font-bold text-xs uppercase tracking-wider transition cursor-pointer mt-2"
              >
                Buat Pesanan
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
