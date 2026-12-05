import React from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHead,
  TD,
  TH,
  TableWrap
} from '../poCore';

export default function PurchasingCategoriesTab({
  categories = [],
  setCategoryModal = () => {},
  products = [],
  deleteCategory = () => {}
}) {
  return (
    <>
      <PageHead
        title="Kategori Produk"
        desc="Kategori master yang dipublikasikan ke filter katalog toko. Input produk wajib memilih dari daftar ini agar filter toko selalu sinkron."
        badge={<Badge tone="gray">{categories.length} kategori</Badge>}
        actions={
          <Button icon="plus" onClick={() => setCategoryModal({ mode: 'create', form: { name: '' } })}>
            Kategori Baru
          </Button>
        }
      />

      <Card
        title="Daftar Kategori"
        subtitle="Urutan filter di toko mengikuti urutan daftar ini."
        action={<Badge tone="gray">{products.length} produk terhubung</Badge>}
      >
        <TableWrap>
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className={TH}>Kategori</th>
              <th className={`${TH} text-center`}>Jumlah Produk</th>
              <th className={`${TH} text-center`}>Status</th>
              <th className={`${TH} text-center`}>Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {categories.map((cat) => {
              const catId = typeof cat === 'object' && cat !== null ? (cat.id ?? cat.backendId ?? null) : null;
              const catName = typeof cat === 'object' && cat !== null ? String(cat.name || '') : String(cat || '');
              const count = products.filter((p) => {
                if (catId != null && p.category_id != null) {
                  return Number(p.category_id) === Number(catId);
                }
                return String(p.category || '').trim().toLowerCase() === catName.trim().toLowerCase();
              }).length;
              return (
                <tr key={catId ?? catName} className="hover:bg-gray-50/70">
                  <td className={`${TD} font-semibold text-gray-900`}>{catName}</td>
                  <td className={`${TD} text-center tabular-nums`}>{count}</td>
                  <td className={`${TD} text-center`}>
                    <Badge tone={count > 0 ? 'teal' : 'gray'}>{count > 0 ? 'Dipakai' : 'Kosong'}</Badge>
                  </td>
                  <td className={`${TD} text-center`}>
                    <div className="inline-flex items-center justify-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        icon="edit"
                        onClick={() =>
                          setCategoryModal({
                            mode: 'edit',
                            id: catId ?? catName,
                            oldName: catName,
                            form: { name: catName }
                          })
                        }
                      >
                        Ubah
                      </Button>
                      <Button size="xs" variant="dangerOutline" icon="trash" onClick={() => deleteCategory(cat)}>
                        Hapus
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        {categories.length === 0 && (
          <EmptyState
            title="Belum ada kategori"
            desc="Tambahkan kategori agar produk bisa difilter di katalog toko."
            icon="filter"
          />
        )}
      </Card>
    </>
  );
}
