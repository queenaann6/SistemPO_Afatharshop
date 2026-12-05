import React from 'react';
import {
  Badge,
  Button,
  Card,
  Icon,
  PageHead,
  TD,
  TH,
  TableWrap,
  fmtDate,
  roleLabel
} from '../poCore';

export default function PurchasingTeamTab({
  team = [],
  setTeamModal = () => {},
  toggleTeam = () => {},
  deleteTeam = () => {},
  canManageTeam = false
}) {
  return (
    <>
      <PageHead
        title="Tim Admin"
        desc="Daftar akun tim finance, purchasing, dan owner. Perubahan akun tim admin dikelola oleh Owner."
        badge={<Badge tone="gray">{team.length} akun</Badge>}
        actions={
          canManageTeam ? (
            <Button
              icon="plus"
              onClick={() =>
                setTeamModal({
                  form: { name: '', email: '', phone: '', role: 'marketing' }
                })
              }
            >
              Akun Tim Baru
            </Button>
          ) : null
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-[11px] text-amber-800 flex items-start gap-2">
        <Icon name="shield" className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
        <p>
          {canManageTeam ? (
            <>
              Anda masuk sebagai <b>Owner</b> dan dapat mengelola akun tim admin (edit, nonaktifkan, dan hapus).
            </>
          ) : (
            <>
              Akun <b>Tim Admin</b> hanya dapat diedit, dinonaktifkan, dan dihapus oleh <b>Owner</b>. Admin dapat
              mengelola ACC, edit, dan status akun mitra melalui menu Mitra.
            </>
          )}
        </p>
      </div>

      <Card>
        <TableWrap>
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className={TH}>Nama</th>
              <th className={TH}>Email</th>
              <th className={`${TH} text-center`}>Peran</th>
              <th className={TH}>Telepon</th>
              <th className={TH}>Dibuat</th>
              <th className={`${TH} text-center`}>Status</th>
              <th className={`${TH} text-center`}>Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {team.map((u) => (
              <tr key={u.id} className="hover:bg-gray-50/70">
                <td className={TD}>
                  <p className="font-semibold text-gray-900">{u.name}</p>
                  <p className="text-[10px] text-gray-400">oleh {u.createdBy || 'System'}</p>
                </td>
                <td className={TD}>{u.email}</td>
                <td className={`${TD} text-center`}>
                  <Badge tone={u.role === 'finance' ? 'emerald' : u.role === 'marketing' ? 'red' : 'amber'}>
                    {roleLabel(u.role)}
                  </Badge>
                </td>
                <td className={TD}>{u.phone || '—'}</td>
                <td className={TD}>{fmtDate(u.createdAt)}</td>
                <td className={`${TD} text-center`}>
                  <Badge tone={u.active ? 'emerald' : 'gray'}>{u.active ? 'Aktif' : 'Nonaktif'}</Badge>
                </td>
                <td className={`${TD} text-center`}>
                  {canManageTeam && u.role !== 'owner' ? (
                    <div className="flex items-center justify-center gap-1.5">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => setTeamModal({ mode: 'edit', id: u.id, form: { ...u, password: '' } })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant={u.active ? 'dangerOutline' : 'primary'}
                        onClick={() => toggleTeam(u)}
                      >
                        {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                      <Button
                        size="xs"
                        variant="danger"
                        onClick={() => deleteTeam(u)}
                      >
                        Hapus
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-gray-400 italic">Hanya Owner</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
    </>
  );
}
