import React, { useState, useMemo } from 'react';
import {
  Badge,
  Button,
  Card,
  Icon,
  MetricCard,
  Modal,
  PageHead,
  ProgressBar,
  Select,
  TD,
  TH,
  TableWrap,
  isBrandMatch,
  num,
  rp,
  sumBy
} from '../poCore';

export default function PurchasingProductSummaryTab({
  productFiltered = [],
  exportProducts = () => {},
  rekapBrand = 'all',
  setRekapBrand = () => {},
  brands = [],
  priceRangeOf = () => 'Rp 0'
}) {
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [onlyOrderedVariants, setOnlyOrderedVariants] = useState(true);
  const [colorFilter, setColorFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');

  const selectedProduct = useMemo(
    () => productFiltered.find((p) => String(p.id) === String(selectedProductId)) || null,
    [productFiltered, selectedProductId]
  );

  const openVariantModal = (p) => {
    setSelectedProductId(p.id);
    setOnlyOrderedVariants(true);
    setColorFilter('all');
    setModelFilter('all');
  };

  const closeVariantModal = () => {
    setSelectedProductId(null);
  };

  const modalColors = useMemo(() => {
    if (!selectedProduct?.variants) return [];
    return [...new Set(selectedProduct.variants.map((v) => String(v.color || '').trim()).filter(Boolean))];
  }, [selectedProduct]);

  const modalModels = useMemo(() => {
    if (!selectedProduct?.variants) return [];
    return [...new Set(selectedProduct.variants.map((v) => String(v.model || 'Standard').trim()).filter(Boolean))];
  }, [selectedProduct]);

  const modalVariants = useMemo(() => {
    if (!selectedProduct?.variants) return [];
    return selectedProduct.variants.filter((v) => {
      const vColor = String(v.color || '').trim();
      const vModel = String(v.model || 'Standard').trim();
      if (colorFilter !== 'all' && vColor !== colorFilter) return false;
      if (modelFilter !== 'all' && vModel !== modelFilter) return false;
      if (onlyOrderedVariants && num(v.used) <= 0) return false;
      return true;
    });
  }, [selectedProduct, colorFilter, modelFilter, onlyOrderedVariants]);

  const totalBySubFilters = useMemo(() => {
    if (!selectedProduct?.variants) return { total: 0, hiddenZero: 0 };
    const matchedAll = selectedProduct.variants.filter((v) => {
      const vColor = String(v.color || '').trim();
      const vModel = String(v.model || 'Standard').trim();
      if (colorFilter !== 'all' && vColor !== colorFilter) return false;
      if (modelFilter !== 'all' && vModel !== modelFilter) return false;
      return true;
    });
    return {
      total: matchedAll.length,
      hiddenZero: matchedAll.filter((v) => num(v.used) <= 0).length
    };
  }, [selectedProduct, colorFilter, modelFilter]);

  return (
    <>
      <PageHead
        title="Rekap Checkout per Produk"
        desc="Klik jumlah varian untuk melihat rincian pesanan per varian, filter stok masuk, warna, dan model."
        badge={<Badge tone="amber">{productFiltered.length} produk</Badge>}
        actions={
          <Button variant="outline" icon="download" onClick={exportProducts}>
            Ekspor Rekap Produk
          </Button>
        }
      />

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        <MetricCard
          label="Total Kuota PO"
          value={`${sumBy(productFiltered, (p) => p.quota)} pcs`}
          tone="slate"
          icon="box"
        />
        <MetricCard
          label="Sudah Dipesan"
          value={`${sumBy(productFiltered, (p) => p.used)} pcs`}
          sub={`${sumBy(productFiltered, (p) => p.invoiceCount)} invoice`}
          tone="amber"
          icon="receipt"
        />
        <MetricCard
          label="Omzet Masuk"
          value={rp(sumBy(productFiltered, (p) => p.omzet))}
          tone="emerald"
          icon="wallet"
        />
        <MetricCard
          label="Sudah Dibayar"
          value={rp(sumBy(productFiltered, (p) => p.paid))}
          sub="terverifikasi"
          tone="blue"
          icon="check"
        />
        <MetricCard
          label="Piutang Berjalan"
          value={rp(sumBy(productFiltered, (p) => p.piutang))}
          sub="sisa belum dibayar"
          tone="red"
          icon="clock"
        />
      </div>

      <Card
        title="Rekap Produk PO"
        subtitle="Klik tombol varian di setiap baris untuk membuka popup rincian seluruh varian"
        action={
          <Select value={rekapBrand} onChange={(e) => setRekapBrand(e.target.value)} className="w-44">
            <option value="all">Semua Brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </Select>
        }
      >
        <TableWrap>
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className={TH}>Produk</th>
              <th className={`${TH} text-center`}>Brand</th>
              <th className={`${TH} text-right`}>Harga</th>
              <th className={`${TH} text-right`}>Invoice</th>
              <th className={`${TH} text-right`}>Terpesan</th>
              <th className={`${TH} text-right`}>Sisa Kuota</th>
              <th className={`${TH} text-right`}>Omzet</th>
              <th className={`${TH} text-right`}>Dibayar</th>
              <th className={`${TH} text-right`}>Piutang</th>
              <th className={`${TH} text-center`}>Varian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {productFiltered.map((p) => {
              const orderedVariantCount = (p.variants || []).filter((v) => num(v.used) > 0).length;
              const rawPrice = priceRangeOf(p);
              const priceLabel = typeof rawPrice === 'string' ? rawPrice : (rawPrice?.label || rp(num(p.price)));
              return (
                <tr key={p.id} className="hover:bg-gray-50/70">
                  <td className={TD}>
                    <div className="flex items-center gap-2.5">
                      {p.image ? (
                        <img src={p.image} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0 bg-gray-100" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-gray-100 shrink-0 flex items-center justify-center text-gray-400 text-[10px]">
                          PO
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-gray-900">{p.title}</p>
                        <p className="text-[10px] text-gray-400">
                          {p.batch || 'Tanpa Batch'} · Tutup {p.closeDate || '-'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={`${TD} text-center`}>
                    <Badge tone="amber">{p.brand}</Badge>
                  </td>
                  <td className={`${TD} text-right font-semibold text-gray-900 whitespace-nowrap tabular-nums`}>{priceLabel}</td>
                  <td className={`${TD} text-right tabular-nums`}>{p.invoiceCount}</td>
                  <td className={`${TD} text-right font-semibold text-amber-700 whitespace-nowrap tabular-nums`}>{p.used} pcs</td>
                  <td className={`${TD} text-right tabular-nums`}>
                    <Badge tone={p.remaining === 0 ? 'red' : p.remaining < 10 ? 'amber' : 'emerald'}>
                      {p.remaining} pcs
                    </Badge>
                  </td>
                  <td className={`${TD} text-right font-bold text-gray-900 whitespace-nowrap tabular-nums`}>{rp(p.omzet)}</td>
                  <td className={`${TD} text-right font-semibold text-emerald-700 whitespace-nowrap tabular-nums`}>{rp(p.paid)}</td>
                  <td className={`${TD} text-right font-semibold whitespace-nowrap tabular-nums ${num(p.piutang) > 0 ? 'text-rose-600' : 'text-gray-400'}`}>
                    {rp(p.piutang)}
                  </td>
                  <td className={`${TD} text-center`}>
                    <button
                      type="button"
                      onClick={() => openVariantModal(p)}
                      className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg cursor-pointer transition whitespace-nowrap"
                    >
                      <span>{(p.variants || []).length} varian</span>
                      {orderedVariantCount > 0 && (
                        <span className="text-[10px] bg-amber-600 text-white px-1.5 py-0.5 rounded-full">
                          {orderedVariantCount} aktif
                        </span>
                      )}
                      <Icon name="eye" className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {productFiltered.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-xs text-gray-400">
                  Belum ada data produk PO untuk filter ini.
                </td>
              </tr>
            )}
          </tbody>
        </TableWrap>
      </Card>

      {selectedProduct && (
        <Modal
          title={`Detail Varian · ${selectedProduct.title}`}
          subtitle={`${selectedProduct.brand} · ${(selectedProduct.variants || []).length} total varian · ${selectedProduct.used}/${selectedProduct.quota} pcs terpesan`}
          size="xl"
          onClose={closeVariantModal}
          footer={
            <Button variant="outline" onClick={closeVariantModal}>
              Tutup
            </Button>
          }
        >
          <div className="space-y-4">
            {/* Ringkasan Keuangan & Kuota Produk */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-2.5">
                <p className="text-[10px] font-semibold text-gray-500 uppercase">Total Pesanan</p>
                <p className="text-sm font-bold text-gray-900 mt-0.5 whitespace-nowrap tabular-nums">{selectedProduct.used} / {selectedProduct.quota} pcs</p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                <p className="text-[10px] font-semibold text-emerald-700 uppercase">Omzet</p>
                <p className="text-sm font-bold text-emerald-900 mt-0.5 whitespace-nowrap tabular-nums">{rp(selectedProduct.omzet)}</p>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-2.5">
                <p className="text-[10px] font-semibold text-sky-700 uppercase">Sudah Dibayar</p>
                <p className="text-sm font-bold text-sky-900 mt-0.5 whitespace-nowrap tabular-nums">{rp(selectedProduct.paid)}</p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                <p className="text-[10px] font-semibold text-rose-700 uppercase">Piutang</p>
                <p className="text-sm font-bold text-rose-900 mt-0.5 whitespace-nowrap tabular-nums">{rp(selectedProduct.piutang)}</p>
              </div>
            </div>

            {/* Filter Controls: Checkbox Qty > 0 + Dropdown Warna & Model */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50/60 border border-amber-200/80 rounded-xl p-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyOrderedVariants}
                  onChange={(e) => setOnlyOrderedVariants(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                />
                <span>Hanya Varian Ada Pesanan (Qty &gt; 0)</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={colorFilter}
                  onChange={(e) => setColorFilter(e.target.value)}
                  className="w-40 text-xs"
                >
                  <option value="all">Semua Warna</option>
                  {modalColors.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>

                <Select
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  className="w-40 text-xs"
                >
                  <option value="all">Semua Model</option>
                  {modalModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {onlyOrderedVariants && totalBySubFilters.hiddenZero > 0 && (
              <p className="text-[11px] text-amber-800 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200/70">
                Menampilkan <b>{modalVariants.length}</b> varian yang memiliki pesanan (<b>{totalBySubFilters.hiddenZero}</b> varian Qty 0 disembunyikan). Hapus centang di atas untuk melihat seluruh varian.
              </p>
            )}

            <div className="border border-gray-200 rounded-xl overflow-hidden max-h-[50vh] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
                  <tr>
                    <th className={TH}>Model</th>
                    <th className={TH}>Warna</th>
                    <th className={`${TH} text-center`}>Size</th>
                    <th className={TH}>SKU</th>
                    <th className={`${TH} text-right`}>Kuota</th>
                    <th className={`${TH} text-right`}>Dipesan (Qty)</th>
                    <th className={`${TH} text-right`}>Sisa</th>
                    <th className={TH}>Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {modalVariants.map((v) => {
                    const rem = Math.max(0, num(v.quota) - num(v.used));
                    const isEmpty = num(v.used) <= 0;
                    return (
                      <tr
                        key={v.id || `${v.model}-${v.color}-${v.size}`}
                        className={isEmpty ? 'opacity-45 bg-gray-50/40' : 'hover:bg-amber-50/30'}
                      >
                        <td className={`${TD} font-medium text-gray-800`}>{v.model || 'Standard'}</td>
                        <td className={`${TD} font-semibold text-gray-900`}>{v.color || '-'}</td>
                        <td className={`${TD} text-center`}>
                          <Badge tone="gray">{v.size || 'ALL'}</Badge>
                        </td>
                        <td className={`${TD} font-mono text-[10px] text-gray-500`}>{v.sku || '-'}</td>
                        <td className={`${TD} text-right tabular-nums`}>{num(v.quota)}</td>
                        <td className={`${TD} text-right font-bold tabular-nums whitespace-nowrap ${isEmpty ? 'text-gray-400' : 'text-amber-700'}`}>
                          {num(v.used)} pcs
                        </td>
                        <td className={`${TD} text-right tabular-nums`}>
                          <Badge tone={rem === 0 ? 'red' : rem <= 5 ? 'amber' : 'emerald'}>
                            {rem} pcs
                          </Badge>
                        </td>
                        <td className={`${TD} w-28`}>
                          <ProgressBar
                            value={num(v.used)}
                            max={num(v.quota)}
                            tone={rem === 0 ? 'red' : isEmpty ? 'gray' : 'amber'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {modalVariants.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-xs text-gray-400">
                        Tidak ada varian yang cocok dengan filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
