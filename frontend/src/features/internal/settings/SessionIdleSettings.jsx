import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { systemApi } from '@/api/system.api';

const ROLE_LABELS = {
  SUPERADMIN: 'Super Admin',
  ADMIN_INTERNAL: 'Admin Internal',
  PENERBIT: 'Penerbit',
  VERIFIKATOR: 'Verifikator',
  DISTRIBUTOR: 'Distributor',
  PENTASHIH: 'Pentashih',
  DOKUMENTATOR: 'Dokumentator',
  KEPALA_LPMQ: 'Kepala LPMQ',
  PENANDATANGAN: 'Penandatangan',
  PEMARAF: 'Pemaraf',
};

const inputClass = 'rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-700 focus:outline-none focus:ring-1 focus:ring-brand-700';

const MinutesSelect = ({ id, value, options, onChange, disabled }) => (
  <select id={id} className={inputClass} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
    {options.map((minutes) => <option key={minutes} value={minutes}>{minutes} menit</option>)}
  </select>
);

// Batas diam (idle) sebelum sesi pengguna berakhir sendiri.
export const SessionIdleSettings = () => {
  const [policy, setPolicy] = useState(null);
  const [draftDefault, setDraftDefault] = useState(null);
  const [draftRoles, setDraftRoles] = useState({});
  const [newRole, setNewRole] = useState('');
  const [newMinutes, setNewMinutes] = useState(30);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  const apply = (data) => {
    setPolicy(data);
    setDraftDefault(data.default_minutes);
    setDraftRoles(Object.fromEntries(data.roles.map((row) => [row.role, row.idle_minutes])));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await systemApi.getSessionIdlePolicies();
      if (res?.data) apply(res.data);
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Pengaturan sesi belum dapat dimuat.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (role, minutes, label) => {
    setBusy(role || 'default');
    setMessage(null);
    try {
      await systemApi.setSessionIdlePolicy({ role, idle_minutes: minutes });
      await load();
      setMessage({ type: 'success', text: `Batas ${label} disimpan: ${minutes} menit. Berlaku pada permintaan berikutnya.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Batas waktu gagal disimpan.' });
    } finally {
      setBusy(null);
    }
  };

  const removeRole = async (role) => {
    if (!window.confirm(`Hapus aturan khusus ${ROLE_LABELS[role] || role}? Peran itu akan kembali memakai batas umum.`)) return;
    setBusy(role);
    setMessage(null);
    try {
      await systemApi.deleteSessionIdlePolicy(role);
      await load();
      setMessage({ type: 'success', text: `${ROLE_LABELS[role] || role} kembali memakai batas umum.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Aturan gagal dihapus.' });
    } finally {
      setBusy(null);
    }
  };

  const options = policy?.allowed_minutes || [];
  const unusedRoles = Object.keys(ROLE_LABELS).filter((role) => !(role in draftRoles));

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink">Logout Otomatis Saat Tidak Ada Aktivitas</h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Sesi berakhir sendiri setelah pengguna diam selama batas di bawah. Peringatan muncul 1 menit sebelumnya.
            Pengguna dengan beberapa peran tunduk pada batas paling singkat yang berlaku baginya.
          </p>
        </div>
        {loading && <Loader2 aria-label="Memuat" className="h-4 w-4 animate-spin text-ink-muted" />}
      </div>

      {message && (
        <p
          role="status"
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            message.type === 'success' ? 'bg-brand-50 text-brand-800' : 'bg-red-50 text-red-700'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          {message.text}
        </p>
      )}

      {policy && (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface p-4">
            <div>
              <label htmlFor="idle-default" className="block text-xs font-semibold text-ink-muted">Batas umum (semua peran)</label>
              <div className="mt-1">
                <MinutesSelect id="idle-default" value={draftDefault} options={options} onChange={setDraftDefault} disabled={busy === 'default'} />
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={busy === 'default' || draftDefault === policy.default_minutes}
              onClick={() => save(null, draftDefault, 'umum')}
            >
              {busy === 'default' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
              Simpan
            </Button>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-bold text-ink">Pengecualian per Peran</h4>
            {!policy.roles.length && (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-sm text-ink-muted">
                Belum ada pengecualian. Semua peran memakai batas umum {policy.default_minutes} menit.
              </p>
            )}
            {policy.roles.map((row) => (
              <div key={row.role} className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface p-4">
                <div>
                  <label htmlFor={`idle-${row.role}`} className="block text-xs font-semibold text-ink-muted">
                    {ROLE_LABELS[row.role] || row.role}
                  </label>
                  <div className="mt-1">
                    <MinutesSelect
                      id={`idle-${row.role}`}
                      value={draftRoles[row.role]}
                      options={options}
                      disabled={busy === row.role}
                      onChange={(minutes) => setDraftRoles((prev) => ({ ...prev, [row.role]: minutes }))}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy === row.role || draftRoles[row.role] === row.idle_minutes}
                  onClick={() => save(row.role, draftRoles[row.role], ROLE_LABELS[row.role] || row.role)}
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  Simpan
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy === row.role}
                  aria-label={`Hapus aturan ${ROLE_LABELS[row.role] || row.role}`}
                  onClick={() => removeRole(row.role)}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </div>
            ))}
          </div>

          {unusedRoles.length > 0 && (
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-line p-4">
              <div>
                <label htmlFor="idle-new-role" className="block text-xs font-semibold text-ink-muted">Tambah pengecualian</label>
                <select id="idle-new-role" className={`mt-1 ${inputClass}`} value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                  <option value="">Pilih peran…</option>
                  {unusedRoles.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="idle-new-minutes" className="block text-xs font-semibold text-ink-muted">Batas</label>
                <div className="mt-1">
                  <MinutesSelect id="idle-new-minutes" value={newMinutes} options={options} onChange={setNewMinutes} />
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={!newRole || busy === newRole}
                onClick={() => save(newRole, newMinutes, ROLE_LABELS[newRole] || newRole).then(() => setNewRole(''))}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Tambah
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
};

export default SessionIdleSettings;
