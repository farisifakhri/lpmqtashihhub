import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Save } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { landingPageServiceContentApi } from '@/api/landing-page-service-content.api';

const ALL_FIELDS = [
  'title',
  'statement',
  'vision_title',
  'vision_content',
  'mission_title',
  'mission_content',
  'motto_title',
  'motto_content',
  'is_published',
];

const SECTIONS = [
  {
    id: 'statement',
    title: 'Pernyataan Pelayanan',
    fields: ['title', 'statement', 'is_published'],
  },
  { id: 'vision', title: 'Visi', fields: ['vision_title', 'vision_content'] },
  { id: 'mission', title: 'Misi', fields: ['mission_title', 'mission_content'] },
  { id: 'motto', title: 'Motto', fields: ['motto_title', 'motto_content'] },
];

const TEXT_FIELDS = {
  title: { label: 'Judul bagian', maxLength: 150, type: 'input' },
  statement: { label: 'Isi pernyataan pelayanan', maxLength: 10000, type: 'textarea' },
  vision_title: { label: 'Judul visi', maxLength: 100, type: 'input' },
  vision_content: { label: 'Isi visi', maxLength: 5000, type: 'textarea' },
  mission_title: { label: 'Judul misi', maxLength: 100, type: 'input' },
  mission_content: { label: 'Isi misi', maxLength: 5000, type: 'textarea' },
  motto_title: { label: 'Judul motto', maxLength: 100, type: 'input' },
  motto_content: { label: 'Isi motto', maxLength: 2000, type: 'textarea' },
};

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-lpmq-green focus:outline-none focus:ring-1 focus:ring-lpmq-green';

const copyFields = (content) => Object.fromEntries(ALL_FIELDS.map((field) => [field, content[field]]));

export const ServiceContentManagement = () => {
  const [original, setOriginal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const response = await landingPageServiceContentApi.getAdmin();
      if (!response?.data) throw new Error('Konten Maklumat Pelayanan tidak ditemukan.');
      const content = copyFields(response.data);
      setOriginal(content);
      setDraft(content);
    } catch (error) {
      setMessage({ type: 'error', text: error?.message || 'Konten Maklumat Pelayanan gagal dimuat.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage(null);
  };

  const isDirty = (fields) => fields.some((field) => draft?.[field] !== original?.[field]);

  const save = async (fields, savingId) => {
    if (!draft || !original) return;
    if (!isDirty(fields)) {
      setMessage({ type: 'info', text: 'Belum ada perubahan untuk disimpan.' });
      return;
    }

    for (const field of fields) {
      if (field === 'is_published') continue;
      if (!draft[field]?.trim()) {
        setMessage({ type: 'error', text: `${TEXT_FIELDS[field].label} wajib diisi.` });
        return;
      }
    }

    const data = Object.fromEntries(fields.map((field) => [field, draft[field]]));
    setSaving(savingId);
    setMessage(null);
    try {
      const response = await landingPageServiceContentApi.update(data);
      if (!response?.data) throw new Error('Server tidak mengembalikan konten yang tersimpan.');
      const updated = copyFields(response.data);
      setOriginal(updated);
      setDraft((current) => ({ ...current, ...Object.fromEntries(fields.map((field) => [field, updated[field]])) }));
      setMessage({ type: 'success', text: 'Maklumat Pelayanan berhasil disimpan.' });
    } catch (error) {
      setMessage({ type: 'error', text: error?.message || 'Maklumat Pelayanan gagal disimpan.' });
    } finally {
      setSaving(null);
    }
  };

  const renderTextField = (field) => {
    const config = TEXT_FIELDS[field];
    const commonProps = {
      id: `service-content-${field}`,
      name: field,
      maxLength: config.maxLength,
      value: draft?.[field] ?? '',
      disabled: loading || Boolean(saving),
      onChange: (event) => change(field, event.target.value),
      className: INPUT_CLASS,
      required: true,
    };

    return (
      <label key={field} htmlFor={commonProps.id} className="block text-xs font-semibold text-ink-muted">
        {config.label}
        {config.type === 'textarea' ? (
          <textarea {...commonProps} rows={field === 'statement' ? 5 : 3} />
        ) : (
          <input {...commonProps} type="text" />
        )}
      </label>
    );
  };

  return (
    <div className="space-y-4 pb-8" aria-busy={loading || Boolean(saving)}>
      <Card className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">Maklumat Pelayanan</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Kelola pernyataan pelayanan, visi, misi, dan motto yang ditampilkan pada landing page publik LPMQ.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading || Boolean(saving)}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Muat Ulang
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => save(ALL_FIELDS, 'all')}
              disabled={loading || Boolean(saving)}
            >
              {saving === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Simpan Perubahan
            </Button>
          </div>
        </div>

        {message && (
          <p
            role="status"
            aria-live="polite"
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
              message.type === 'success'
                ? 'bg-lpmq-soft text-lpmq-green'
                : message.type === 'info'
                  ? 'bg-surface-subtle text-ink-muted'
                  : 'bg-civic-dangerSoft text-civic-danger'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {message.text}
          </p>
        )}

        {loading && !draft && (
          <p role="status" className="text-sm text-ink-muted">Memuat konten Maklumat Pelayanan...</p>
        )}

        {!loading && !draft && (
          <p role="alert" className="text-sm text-civic-danger">
            Konten belum tersedia. Muat ulang halaman atau hubungi administrator.
          </p>
        )}
      </Card>

      {draft && SECTIONS.map((section) => (
        <Card key={section.id} className="space-y-4">
          <div>
            <h3 className="text-sm font-bold text-ink">{section.title}</h3>
          </div>
          <div className="grid gap-4">
            {section.fields.filter((field) => field !== 'is_published').map(renderTextField)}
            {section.id === 'statement' && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(draft.is_published)}
                  disabled={loading || Boolean(saving)}
                  onChange={(event) => change('is_published', event.target.checked)}
                  className="h-4 w-4 accent-lpmq-green"
                />
                Tampilkan Maklumat Pelayanan pada landing page publik
              </label>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => save(section.fields, section.id)}
            disabled={loading || Boolean(saving)}
          >
            {saving === section.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan
          </Button>
        </Card>
      ))}
    </div>
  );
};

export default ServiceContentManagement;
