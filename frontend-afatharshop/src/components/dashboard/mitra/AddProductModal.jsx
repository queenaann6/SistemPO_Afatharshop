import React, { useState, useMemo, useEffect } from 'react';
import { XIcon } from '../../Icons';
import { feeNominalFor, isBrandMatch } from '../poCore';
import { formatRupiah } from '../../../utils/formatRupiah';
import { dbId } from '../../../services/adapters';

const normalizeVariantsList = (product) => {
  if (!product || !Array.isArray(product.variants)) return [];
  return product.variants.filter((v) => v?.isActive !== false && v?.is_active !== false);
};

export default function AddProductModal({
  isOpen,
  onClose,
  onSave,
  initialData = null,
  products = [],
  brands = [],
  currentUser = null,
  order = null
}) {
  const catalogProducts = useMemo(() => {
    const list = Array.isArray(products) ? products.filter((p) => p && !p.isClosedPO && p.status !== 'closed_po' && p.status !== 'closed') : [];
    return list.length > 0 ? list : (Array.isArray(products) ? products : []);
  }, [products]);

  const resolveInitialProduct = () => {
    const wantedId = initialData?.productId || order?.produkId || order?.items?.[0]?.productId || null;
    const wantedTitle = String(initialData?.title || order?.title || order?.produk || '').trim().toLowerCase();
    return (
      catalogProducts.find((p) => wantedId && (String(p.id) === String(wantedId) || String(p.backendId) === String(wantedId) || `p-${p.id}` === String(wantedId))) ||
      (Array.isArray(products) ? products.find((p) => wantedId && (String(p.id) === String(wantedId) || String(p.backendId) === String(wantedId))) : null) ||
      catalogProducts.find((p) => wantedTitle && String(p.title || p.name || '').trim().toLowerCase() === wantedTitle) ||
      catalogProducts[0] ||
      null
    );
  };

  const [selectedProductId, setSelectedProductId] = useState(() => {
    const p = resolveInitialProduct();
    return p ? String(p.backendId || p.id) : '';
  });
  const [selectedModel, setSelectedModel] = useState(initialData?.variation || initialData?.model || '');
  const [selectedSize, setSelectedSize] = useState(initialData?.size || '');
  const [selectedColor, setSelectedColor] = useState(initialData?.color || '');
  const [qty, setQty] = useState(initialData?.qty || 1);
  const [qtyInput, setQtyInput] = useState(String(Number(initialData?.qty) || 1));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const eq = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  const selectedProduct = useMemo(() => {
    if (!selectedProductId) return resolveInitialProduct();
    return (
      (Array.isArray(products) ? products : []).find(
        (p) => String(p.backendId || p.id) === String(selectedProductId) || String(p.id) === String(selectedProductId)
      ) || resolveInitialProduct()
    );
  }, [selectedProductId, products, initialData, order]);

  const variants = useMemo(() => normalizeVariantsList(selectedProduct), [selectedProduct]);

  const models = useMemo(() => {
    const fromVariants = [...new Set(variants.map((v) => String(v.model || '').trim()).filter(Boolean))];
    if (fromVariants.length > 0) return fromVariants;
    const fromMeta = Array.isArray(selectedProduct?.models)
      ? selectedProduct.models.map((m) => (typeof m === 'object' ? m.name : m)).filter(Boolean)
      : [];
    return fromMeta.length > 0 ? fromMeta : ['Standard'];
  }, [variants, selectedProduct]);

  const sizes = useMemo(() => {
    const filtered = selectedModel
      ? variants.filter((v) => !v.model || eq(v.model, selectedModel))
      : variants;
    const list = [...new Set(filtered.map((v) => String(v.size || '').trim()).filter(Boolean))];
    if (list.length > 0) return list;
    const allSizes = [...new Set(variants.map((v) => String(v.size || '').trim()).filter(Boolean))];
    if (allSizes.length > 0) return allSizes;
    return Array.isArray(selectedProduct?.sizes) && selectedProduct.sizes.length > 0 ? selectedProduct.sizes : ['ALL'];
  }, [variants, selectedModel, selectedProduct]);

  const colors = useMemo(() => {
    const filtered = variants.filter((v) => {
      const mOk = !selectedModel || !v.model || eq(v.model, selectedModel);
      const sOk = !selectedSize || !v.size || eq(v.size, selectedSize);
      return mOk && sOk;
    });
    const list = [...new Set(filtered.map((v) => String(v.color || '').trim()).filter(Boolean))];
    if (list.length > 0) return list;
    const allColors = [...new Set(variants.map((v) => String(v.color || '').trim()).filter(Boolean))];
    if (allColors.length > 0) return allColors;
    const optColors = Array.isArray(selectedProduct?.colors)
      ? selectedProduct.colors.map((c) => (typeof c === 'object' ? c.name : c)).filter(Boolean)
      : [];
    return optColors.length > 0 ? optColors : ['Standard'];
  }, [variants, selectedModel, selectedSize, selectedProduct]);

  useEffect(() => {
    if (!isOpen) return;
    const initProd = resolveInitialProduct();
    if (initProd) {
      setSelectedProductId(String(initProd.backendId || initProd.id));
    }
    const initQty = Math.max(1, Number(initialData?.qty) || 1);
    setQty(initQty);
    setQtyInput(String(initQty));
    setSelectedModel(initialData?.variation || initialData?.model || '');
    setSelectedSize(initialData?.size || '');
    setSelectedColor(initialData?.color || '');
    setSaveError('');
    setIsSaving(false);
  }, [isOpen, initialData]);

  useEffect(() => {
    if (!isOpen) return;
    if (models.length > 0) {
      const matched = models.find((m) => eq(m, selectedModel));
      if (!selectedModel || !matched) {
        setSelectedModel(models[0]);
      } else if (matched !== selectedModel) {
        setSelectedModel(matched);
      }
    }
  }, [isOpen, models, selectedModel]);

  useEffect(() => {
    if (!isOpen) return;
    if (sizes.length > 0) {
      const matched = sizes.find((s) => eq(s, selectedSize));
      if (!selectedSize || !matched) {
        setSelectedSize(sizes[0]);
      } else if (matched !== selectedSize) {
        setSelectedSize(matched);
      }
    }
  }, [isOpen, sizes, selectedSize]);

  useEffect(() => {
    if (!isOpen) return;
    if (colors.length > 0) {
      const matched = colors.find((c) => eq(c, selectedColor));
      if (!selectedColor || !matched) {
        setSelectedColor(colors[0]);
      } else if (matched !== selectedColor) {
        setSelectedColor(matched);
      }
    }
  }, [isOpen, colors, selectedColor]);

  const activeVariant = useMemo(() => {
    return (
      variants.find(
        (v) =>
          (!selectedModel || eq(v.model, selectedModel)) &&
          (!selectedSize || eq(v.size, selectedSize)) &&
          (!selectedColor || eq(v.color, selectedColor))
      ) ||
      variants.find(
        (v) =>
          (!selectedModel || eq(v.model, selectedModel)) &&
          (!selectedColor || eq(v.color, selectedColor))
      ) ||
      variants.find((v) => !selectedModel || eq(v.model, selectedModel)) ||
      variants[0] ||
      null
    );
  }, [variants, selectedModel, selectedSize, selectedColor]);

  const priceInfo = useMemo(() => {
    if (!selectedProduct) {
      return {
        unitPrice: Number(initialData?.price) || 0,
        basePrice: Number(initialData?.basePrice || initialData?.price) || 0,
        feePerUnit: Number(initialData?.feeNominal) || 0,
        addonPerUnit: Number(initialData?.addon) || 0
      };
    }
    const sellingPrice =
      Number(activeVariant?.sellingPrice ?? activeVariant?.basePrice ?? activeVariant?.price) ||
      Number(selectedProduct.sellingPrice ?? selectedProduct.basePrice ?? selectedProduct.price) ||
      Number(initialData?.basePrice || initialData?.price) ||
      0;
    const isSale = Boolean(selectedProduct.isSale || selectedProduct.is_sale);
    const salePct = Number(selectedProduct.discountPercent ?? selectedProduct.discount_percent) || 0;
    const basePrice = isSale && salePct > 0 && sellingPrice > 0
      ? Math.round(sellingPrice * (1 - salePct / 100))
      : sellingPrice;
    const brandObj = (brands || []).find((b) => isBrandMatch(b, { brand: selectedProduct.brand, brandId: selectedProduct.brand_id, name: selectedProduct.brand })) || null;
    const mitraLevel = currentUser?.level || '';
    const explicitUserPrice = activeVariant?.userPrice != null
      ? Number(activeVariant.userPrice)
      : (selectedProduct.userPrice != null && !activeVariant ? Number(selectedProduct.userPrice) : null);
    const computedFee = brandObj ? feeNominalFor(brandObj, mitraLevel, basePrice) : 0;
    const sameInitialProduct = Boolean(
      initialData &&
      dbId(selectedProduct) &&
      dbId(initialData.productId) &&
      Number(dbId(selectedProduct)) === Number(dbId(initialData.productId))
    );
    const fallbackNetPrice = sameInitialProduct && Number(initialData?.price) > 0
      ? Number(initialData.price)
      : Math.max(0, basePrice - computedFee);
    const unitPrice = explicitUserPrice != null && explicitUserPrice > 0
      ? explicitUserPrice
      : (computedFee > 0 ? Math.max(0, basePrice - computedFee) : fallbackNetPrice);
    const feePerUnit = Math.max(0, basePrice - unitPrice);
    const addonPerUnit = Number(activeVariant?.addon) || 0;
    return { unitPrice, basePrice, feePerUnit, addonPerUnit };
  }, [selectedProduct, activeVariant, currentUser, brands, initialData]);

  if (!isOpen) return null;

  const safeQty = Math.max(1, Number(qty) || 1);
  const lineSubtotal = (priceInfo.unitPrice + priceInfo.addonPerUnit) * safeQty;
  const maxAvailable = activeVariant
    ? Math.max(0, (Number(activeVariant.quota ?? activeVariant.stock) || 0) - (Number(activeVariant.used) || 0))
    : null;

  const handleSave = async () => {
    if (isSaving) return;
    if (!onSave) {
      onClose?.();
      return;
    }
    setSaveError('');
    const pTitle = selectedProduct?.title || selectedProduct?.name || initialData?.title || order?.title || 'Produk PO';
    const vModel = activeVariant?.model || selectedModel || 'Standard';
    const vSize = activeVariant?.size || selectedSize || 'ALL';
    const vColor = activeVariant?.color || selectedColor || 'Standard';
    const finalQty = Math.max(1, parseInt(qtyInput || safeQty, 10) || safeQty || 1);
    const finalSubtotal = (priceInfo.unitPrice + priceInfo.addonPerUnit) * finalQty;
    try {
      setIsSaving(true);
      await onSave({
        id: initialData?.id || Date.now(),
        productId: dbId(selectedProduct) || dbId(initialData?.productId) || dbId(order?.produkId) || null,
        variantId: dbId(activeVariant?.id) || dbId(initialData?.variantId) || null,
        addressId: initialData?.addressId ?? null,
        splits: Array.isArray(initialData?.splits) ? initialData.splits : [],
        title: pTitle,
        brand: selectedProduct?.brand || initialData?.brand || order?.brand || '',
        series: selectedProduct?.series || pTitle,
        variant: `${vModel} ${vSize} : ${vColor}`,
        variation: vModel,
        model: vModel,
        size: vSize,
        color: vColor,
        qty: finalQty,
        price: priceInfo.unitPrice,
        basePrice: priceInfo.basePrice,
        feeNominal: priceInfo.feePerUnit,
        discountNominal: priceInfo.feePerUnit * finalQty,
        addon: priceInfo.addonPerUnit,
        subtotal: finalSubtotal,
        dueDate: order?.pelunasanDueDate || selectedProduct?.closeDate || initialData?.dueDate || '-',
        image: selectedProduct?.image || initialData?.image || order?.image || 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=400&q=80'
      });
      onClose?.();
    } catch (err) {
      setSaveError(err?.message || 'Gagal menyimpan perubahan produk. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto border border-stone-200 animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white px-6 py-4 border-b border-stone-100 flex items-center justify-between z-10">
          <h3 className="font-bold text-sm sm:text-base text-stone-900 tracking-wider uppercase">
            {initialData ? 'Ubah Varian Produk' : 'Tambah Produk Katalog PO'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center transition cursor-pointer"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs text-stone-700">
          {catalogProducts.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-stone-800">
                Produk Katalog PO:
              </label>
              <select
                value={selectedProduct ? String(selectedProduct.backendId || selectedProduct.id) : ''}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  setSelectedModel('');
                  setSelectedSize('');
                  setSelectedColor('');
                }}
                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#6B1416]"
              >
                {catalogProducts.map((p) => (
                  <option key={p.id} value={String(p.backendId || p.id)}>
                    {p.title || p.name} {p.brand ? `(${p.brand})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-start gap-4 p-3 bg-stone-50 rounded-2xl border border-stone-200">
            <img
              src={selectedProduct?.image || initialData?.image || order?.image || 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=400&q=80'}
              alt={selectedProduct?.title || 'Produk PO'}
              className="w-20 h-24 rounded-xl object-cover shrink-0 border border-stone-200 shadow-xs"
            />
            <div className="flex-1 space-y-1">
              <h4 className="font-bold text-stone-900 text-sm leading-tight uppercase">
                {selectedProduct?.title || selectedProduct?.name || initialData?.title || order?.title || 'Produk PO'}
              </h4>
              <p className="font-bold text-base text-[#6B1416] whitespace-nowrap tabular-nums">
                {formatRupiah(priceInfo.unitPrice)}
                {priceInfo.addonPerUnit > 0 && (
                  <span className="text-[11px] font-normal text-amber-700 ml-1 whitespace-nowrap">
                    (+{formatRupiah(priceInfo.addonPerUnit)} add-on)
                  </span>
                )}
              </p>
              <div className="mt-1.5 p-2 bg-amber-50/80 rounded-xl border border-amber-200/80 text-[11px] text-amber-900">
                <span className="font-bold text-amber-800">
                  {selectedProduct?.batch || 'Pre-Order Aktif'}
                </span>
                <p className="text-[10px] text-amber-700 mt-0.5">
                  Tutup PO: {selectedProduct?.tutup_po || selectedProduct?.closeDate || order?.closeDate || 'Sesuai jadwal PO'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-stone-800">Model / Variasi:</label>
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1 border border-stone-100 rounded-2xl bg-stone-50/40">
              {models.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedModel(m)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-semibold transition border cursor-pointer ${
                    selectedModel === m
                      ? 'bg-amber-100 text-amber-950 border-amber-300 ring-1 ring-amber-300 font-bold'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-stone-800">Ukuran:</label>
            <div className="flex flex-wrap gap-2">
              {sizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSelectedSize(s)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition border cursor-pointer ${
                    selectedSize === s
                      ? 'bg-amber-100 text-amber-950 border-amber-300 ring-1 ring-amber-300 font-bold'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-stone-800">Warna:</label>
            <div className="flex flex-wrap gap-2">
              {colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedColor(c)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition border cursor-pointer ${
                    selectedColor === c
                      ? 'bg-amber-100 text-amber-950 border-amber-300 ring-1 ring-amber-300 font-bold'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-stone-800">Kuantitas:</label>
              {maxAvailable !== null && (
                <span className="text-[11px] text-stone-500">Sisa kuota varian: <b>{maxAvailable}</b> pcs</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-stone-300 rounded-xl overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(1, safeQty - 1);
                    setQty(next);
                    setQtyInput(String(next));
                  }}
                  className="w-8 h-8 flex items-center justify-center text-stone-600 hover:bg-stone-100 font-bold cursor-pointer"
                >
                  -
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={qtyInput}
                  onChange={(e) => {
                    const digits = String(e.target.value ?? '').replace(/\D/g, '');
                    if (digits === '') {
                      setQtyInput('');
                      return;
                    }
                    const stripped = digits.replace(/^0+(?=\d)/, '');
                    const parsed = Math.max(1, parseInt(stripped, 10) || 1);
                    setQty(parsed);
                    setQtyInput(String(parsed));
                  }}
                  onBlur={() => {
                    const safe = Math.max(1, parseInt(qtyInput, 10) || safeQty || 1);
                    setQty(safe);
                    setQtyInput(String(safe));
                  }}
                  className="w-12 text-center font-bold text-stone-800 text-xs py-1.5 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = safeQty + 1;
                    setQty(next);
                    setQtyInput(String(next));
                  }}
                  className="w-8 h-8 flex items-center justify-center text-stone-600 hover:bg-stone-100 font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
              <span className="text-stone-400 text-xs">
                Subtotal: <strong className="text-stone-800 whitespace-nowrap tabular-nums">{formatRupiah(lineSubtotal)}</strong>
              </span>
            </div>
          </div>

          {saveError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {saveError}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || (!selectedProduct && !variants.length && !initialData)}
              className="w-full bg-[#B68D40] hover:bg-[#9E7730] disabled:opacity-50 text-white font-bold py-3 rounded-2xl shadow-sm transition cursor-pointer text-xs"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
