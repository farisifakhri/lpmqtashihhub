import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { masterApi } from '@/api/master.api';
import { AlertTriangle, CheckCircle2, Clock, Loader2, Save } from 'lucide-react';

const FIELDS = ['fee_per_unit', 'duration_initial', 'duration_revision', 'duration_dummy'];
const toDraft = (item) => Object.fromEntries(FIELDS.map((key) => [key, String(Number(item[key] ?? 0))]));

const formatRupiah = (value) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);

// Sumber tunggal tarif PNBP & SLA per item: dipakai formulir penerbit, kalkulator verifikator, dan SLA distributor.
export const JenisNaskahItemSettings = () => {
  const [items, setItems] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await masterApi.getJenisNaskahItems();
      const list = Array.isArray(res?.data) ? res.data : [];
      setItems(list);
      setDrafts(Object.fromEntries(list.map((item) => [item.id, toDraft(item)])));
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Master item jenis naskah belum dapat dimuat.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isDirty = (item) => FIELDS.some((key) => drafts[item.id]?.[key] !== toDraft(item)[key]);

  const handleChange = (id, key, value) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
  };

  const handleSave = async (item) => {
    const draft = drafts[item.id];
    const payload = Object.fromEntries(FIELDS.map((key) => [key, Number(draft[key])]));
    if (FIELDS.some((key) => !Number.isFinite(payload[key]) || payload[key] < 0)) {
      setMessage({ type: 'error', text: `Nilai ${item.name} harus angka 0 atau lebih.` });
      return;
    }
    setSavingId(item.id);
    setMessage(null);
    try {
      const res = await masterApi.updateJenisNaskahItem(item.id, payload);
      const updated = res?.data || { ...item, ...payload };
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      setDrafts((prev) => ({ ...prev, [item.id]: toDraft(updated) }));
      setMessage({ type: 'success', text: `Tarif & SLA ${item.name} tersimpan. Berlaku untuk perhitungan berikutnya.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Tarif & SLA belum dapat disimpan.' });
    } finally {
      setSavingId(null);
    }
  };

  const inputClass =
    'w-24 px-2 py-1.5 text-sm text-right border border-line rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-brand-700 focus:border-brand-700';

  return (
    <Card>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-700" aria-hidden="true" />
            Tarif & SLA per Item Jenis Naskah
          </h2>
          <p className="text-xs text-ink-muted mt-1 max-w-3xl">
            Acuan kalkulator verifikator, formulir penerbit, dan SLA distributor. Item dasar memakai durasi mutlak,
            item tambahan menambah hari kerja (+HK). Perubahan hanya berlaku untuk perhitungan berikutnya; tagihan dan
            penugasan yang sudah terbit tidak berubah.
          </p>
        </div>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-brand-700" aria-label="Memuat" />}
      </div>

      {message && (
        <div
          role="status"
          className={`mb-4 p-3 rounded-lg flex items-center gap-2 text-sm border ${
            message.type === 'success'
              ? 'bg-brand-50 border-brand-100 text-brand-800'
              : 'bg-civic-dangerSoft border-civic-dangerLine text-civic-danger'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="overflow-x-auto -mx-6">
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead>
            <tr className="bg-brand-100 text-brand-700 text-xs font-semibold uppercase tracking-wider">
              <th className="py-3 px-6">Item</th>
              <th className="py-3 px-4">Peran</th>
              <th className="py-3 px-4 text-right">Tarif / Unit</th>
              <th className="py-3 px-4 text-right">SLA Awal</th>
              <th className="py-3 px-4 text-right">SLA Revisi</th>
              <th className="py-3 px-4 text-right">SLA Dumi</th>
              <th className="py-3 px-6 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-sm">
            {items.map((item) => {
              const draft = drafts[item.id] || toDraft(item);
              const unit = Number(item.unit_fee_rate ?? 1);
              const isDasar = item.role === 'DASAR';
              return (
                <tr key={item.id} className="hover:bg-canvas">
                  <td className="py-2.5 px-6">
                    <div className="font-semibold text-ink">{item.name}</div>
                    <div className="text-xs text-ink-muted font-mono">{item.code}</div>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-ink-muted">
                    {isDasar ? 'Dasar (mutlak)' : 'Tambahan (+HK)'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      aria-label={`Tarif per unit ${item.name}`}
                      className={`${inputClass} w-32`}
                      value={draft.fee_per_unit}
                      onChange={(e) => handleChange(item.id, 'fee_per_unit', e.target.value)}
                    />
                    {unit !== 1 && (
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        × {unit} unit = {formatRupiah(Number(draft.fee_per_unit || 0) * unit)}
                      </div>
                    )}
                  </td>
                  {['duration_initial', 'duration_revision', 'duration_dummy'].map((key) => (
                    <td key={key} className="py-2.5 px-4 text-right">
                      <input
                        type="number"
                        min={isDasar ? 1 : 0}
                        step="1"
                        aria-label={`${key === 'duration_initial' ? 'SLA awal' : key === 'duration_revision' ? 'SLA revisi' : 'SLA dumi'} ${item.name} (hari kerja)`}
                        className={inputClass}
                        value={draft[key]}
                        onChange={(e) => handleChange(item.id, key, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="py-2.5 px-6 text-right">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!isDirty(item) || savingId === item.id}
                      onClick={() => handleSave(item)}
                      icon={savingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    >
                      Simpan
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

export default JenisNaskahItemSettings;
