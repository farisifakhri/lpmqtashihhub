import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit2, Plus, Trash2, Upload, X } from 'lucide-react';
import { landingPageSlideApi } from '@/api/landing-page-slide.api';
import defaultHeroImage from '@/assets/hero-beranda.webp';

const HERO_IMAGE_MIN_WIDTH = 2560;
const HERO_IMAGE_MIN_HEIGHT = 1128;
const HERO_ASPECT_RATIO = 1024 / 451;

async function getWebpDimensions(file) {
  if (!file?.slice) return null;
  const bytes = new Uint8Array(await file.slice(0, 30).arrayBuffer());
  const textAt = (offset, length) => String.fromCharCode(...bytes.slice(offset, offset + length));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const uint24LE = (offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
  const chunk = textAt(12, 4);

  if (chunk === 'VP8X' && bytes.length >= 30) {
    return { width: 1 + uint24LE(24), height: 1 + uint24LE(27) };
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  if (chunk === 'VP8 ' && bytes.length >= 30) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  }
  return null;
}

const EMPTY_FORM = {
  title: '',
  description: '',
  alt_text: '',
  display_order: 0,
  is_published: false,
  file: null,
};

export function HeroSlideManagement() {
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageDimensions, setImageDimensions] = useState(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState(null);
  const previewUrls = useRef(new Set());
  const uploadPreviewUrl = useRef('');
  const imageInspectionRequest = useRef(0);

  const releasePreviews = useCallback(() => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
  }, []);

  const fetchSlides = useCallback(async () => {
    setLoading(true);
    setError('');
    releasePreviews();
    setSlides([]);
    try {
      const response = await landingPageSlideApi.listAdmin();
      const items = await Promise.all((response.data || []).map(async (slide) => {
        const imagePreviewUrl = await landingPageSlideApi.fetchImageBlobUrl(slide.id);
        previewUrls.current.add(imagePreviewUrl);
        return { ...slide, imagePreviewUrl };
      }));
      setSlides(items);
    } catch (requestError) {
      releasePreviews();
      setError(requestError.message || 'Daftar slideshow beranda tidak dapat dimuat.');
    } finally {
      setLoading(false);
    }
  }, [releasePreviews]);

  useEffect(() => {
    fetchSlides();
    return () => {
      if (uploadPreviewUrl.current) URL.revokeObjectURL(uploadPreviewUrl.current);
      releasePreviews();
    };
  }, [fetchSlides, releasePreviews]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 4000);
  };

  const openNew = () => {
    imageInspectionRequest.current += 1;
    setEditingId(null);
    setForm({ ...EMPTY_FORM, display_order: slides.length });
    setFormError('');
    setPreviewUrl('');
    setImageDimensions(null);
    setFormOpen(true);
  };

  const openReplaceFallback = () => {
    imageInspectionRequest.current += 1;
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      alt_text: 'Layanan Surat Tanda Tashih Al-Qur’an',
      is_published: true,
    });
    setFormError('');
    setPreviewUrl(defaultHeroImage);
    setImageDimensions(null);
    setFormOpen(true);
  };

  const openEdit = (slide) => {
    imageInspectionRequest.current += 1;
    setEditingId(slide.id);
    setForm({
      title: slide.title,
      description: slide.description || '',
      alt_text: slide.alt_text,
      display_order: slide.display_order,
      is_published: slide.is_published,
      file: null,
    });
    setFormError('');
    setPreviewUrl(slide.imagePreviewUrl);
    setImageDimensions(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (submitting) return;
    imageInspectionRequest.current += 1;
    if (uploadPreviewUrl.current) {
      URL.revokeObjectURL(uploadPreviewUrl.current);
      uploadPreviewUrl.current = '';
    }
    setFormOpen(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setPreviewUrl('');
    setImageDimensions(null);
    setFormError('');
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0] || null;
    const requestId = ++imageInspectionRequest.current;
    if (uploadPreviewUrl.current) URL.revokeObjectURL(uploadPreviewUrl.current);
    uploadPreviewUrl.current = file ? URL.createObjectURL(file) : '';
    setForm((current) => ({ ...current, file }));
    setImageDimensions(null);
    setPreviewUrl(file ? uploadPreviewUrl.current : editingId
      ? slides.find((slide) => slide.id === editingId)?.imagePreviewUrl || ''
      : '');
    if (file) {
      try {
        const dimensions = await getWebpDimensions(file);
        if (requestId === imageInspectionRequest.current) setImageDimensions(dimensions);
      } catch {
        if (requestId === imageInspectionRequest.current) setImageDimensions(null);
      }
    }
  };

  const saveSlide = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!form.alt_text.trim()) {
      setFormError('Teks alternatif gambar wajib diisi.');
      return;
    }
    if (!editingId && !form.file) {
      setFormError('Gambar WebP wajib diunggah.');
      return;
    }
    if (form.file && !form.file.name.toLowerCase().endsWith('.webp')) {
      setFormError('Gambar harus berformat WebP.');
      return;
    }
    if (form.file && form.file.size > 5 * 1024 * 1024) {
      setFormError('Ukuran gambar maksimal 5 MB.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('title', form.title.trim());
      payload.append('description', form.description.trim());
      payload.append('alt_text', form.alt_text.trim());
      payload.append('display_order', String(form.display_order));
      payload.append('is_published', String(form.is_published));
      if (form.file) payload.append('file', form.file);

      if (editingId) {
        await landingPageSlideApi.update(editingId, payload);
        showToast('Slide beranda berhasil diperbarui.');
      } else {
        await landingPageSlideApi.create(payload);
        showToast(form.is_published ? 'Slide beranda berhasil dipublikasikan.' : 'Slide beranda berhasil disimpan sebagai draf.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM });
      setPreviewUrl('');
      if (uploadPreviewUrl.current) {
        URL.revokeObjectURL(uploadPreviewUrl.current);
        uploadPreviewUrl.current = '';
      }
      await fetchSlides();
    } catch (requestError) {
      setFormError(requestError.message || 'Slide beranda tidak dapat disimpan.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await landingPageSlideApi.delete(deleteTarget.id);
      setDeleteTarget(null);
      showToast('Slide beranda berhasil dihapus.');
      await fetchSlides();
    } catch (requestError) {
      showToast(requestError.message || 'Slide beranda tidak dapat dihapus.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-5" aria-labelledby="hero-slide-management-title">
      {toast && (
        <div role={toast.type === 'error' ? 'alert' : 'status'} className={`fixed bottom-6 right-6 z-[90] flex items-center gap-3 rounded-xl border px-4 py-3 shadow-lg ${toast.type === 'error' ? 'border-civic-dangerLine bg-civic-dangerSoft text-civic-danger' : 'border-brand-200 bg-brand-50 text-brand-900'}`}>
          {toast.type === 'error' ? <AlertCircle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
          <span className="text-sm font-semibold">{toast.message}</span>
        </div>
      )}
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-2xs font-bold text-brand-800">Konten publik landing page</span>
          <h2 id="hero-slide-management-title" className="mt-2 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Slideshow Beranda</h2>
          <p className="mt-1 text-sm text-ink-muted">Kelola gambar beranda. Berkas WebP disimpan tanpa kompresi ulang. Gunakan rasio banner 2,27:1 dan resolusi minimal 2560 × 1128 px agar tetap tajam di layar beresolusi tinggi (maksimal 5 MB).</p>
        </div>
        <button type="button" onClick={openNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600">
          <Plus className="h-4 w-4" /> Tambah Slide
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-4 text-sm text-civic-danger">{error}</div>}
      {loading && <div aria-busy="true" aria-label="Memuat slideshow" className="h-32 animate-pulse rounded-2xl border border-line bg-surface-subtle" />}
      {!loading && !error && !slides.some((slide) => slide.is_published) && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="aspect-[1024/451] bg-brand-950">
              <img src={defaultHeroImage} alt="Gambar bawaan slideshow beranda" className="h-full w-full object-cover" />
            </div>
            <div className="space-y-3 p-4">
              <div>
                <h3 className="text-sm font-bold text-ink">Gambar bawaan</h3>
                <p className="mt-1 text-xs text-ink-muted">Gambar ini tampil di beranda sampai slide WebP pertama dipublikasikan.</p>
              </div>
              <button type="button" onClick={openReplaceFallback} className="w-full rounded-xl border border-brand-200 px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                Ganti gambar bawaan
              </button>
            </div>
          </article>
        </div>
      )}
      {!loading && slides.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {slides.map((slide) => (
            <article key={slide.id} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
              <div className="aspect-[1024/451] bg-brand-950">
                <img src={slide.imagePreviewUrl} alt={slide.alt_text} className="h-full w-full object-cover" />
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-ink">{slide.title || slide.alt_text}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{slide.description || slide.alt_text}</p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-2xs font-semibold ${slide.is_published ? 'border-civic-successLine bg-civic-successSoft text-civic-success' : 'border-line bg-surface-subtle text-ink-muted'}`}>
                    {slide.is_published ? 'Dipublikasikan' : 'Draft'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-line pt-3">
                  <span className="text-xs text-ink-muted">Urutan {slide.display_order + 1} · WebP</span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => openEdit(slide)} aria-label={`Edit ${slide.title || slide.alt_text}`} className="rounded-lg border border-line p-2 text-ink-muted hover:text-brand-700"><Edit2 className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setDeleteTarget(slide)} aria-label={`Hapus ${slide.title || slide.alt_text}`} className="rounded-lg border border-line p-2 text-civic-danger hover:bg-civic-dangerSoft"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <form onSubmit={saveSlide} className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-ink">{editingId ? 'Edit Slide Beranda' : 'Tambah Slide Beranda'}</h3>
                <p className="mt-1 text-xs text-ink-muted">WebP, maksimal 5 MB. Anjuran: 2560 × 1128 px atau lebih, dengan rasio 2,27:1. Berkas tidak dikompresi ulang. Pakai gambar tanpa tulisan; isi Judul dan Deskripsi tampilan di bawah agar teks tetap terbaca di HP.</p>
              </div>
              <button type="button" onClick={closeForm} aria-label="Tutup formulir" className="rounded-lg p-2 text-ink-muted hover:bg-surface-subtle"><X className="h-5 w-5" /></button>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">Gambar WebP {editingId ? '(opsional untuk mengganti)' : ''}</span>
              <span className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface-subtle px-4 py-3 text-sm font-semibold text-ink hover:border-brand-600">
                <Upload className="h-4 w-4" /> {form.file?.name || 'Pilih gambar WebP'}
                <input type="file" aria-label="Gambar WebP" accept=".webp,image/webp" onChange={handleFileChange} className="sr-only" />
              </span>
            </label>
            {previewUrl && (
              <div className="aspect-[1024/451] overflow-hidden rounded-xl bg-brand-950">
                <img
                  src={previewUrl}
                  alt="Pratinjau gambar slide"
                  className="h-full w-full object-cover"
                  onLoad={(event) => {
                    if (!form.file) {
                      setImageDimensions({
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      });
                    }
                  }}
                />
              </div>
            )}
            {imageDimensions && (
              <div role="status" className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs leading-5 text-ink-muted">
                Resolusi gambar: {imageDimensions.width} × {imageDimensions.height} px.
                {(imageDimensions.width < HERO_IMAGE_MIN_WIDTH || imageDimensions.height < HERO_IMAGE_MIN_HEIGHT) && (
                  <span className="block font-semibold text-civic-warning">Resolusi di bawah anjuran 2560 × 1128 px; gambar bisa tampak lembut saat diperbesar di layar beresolusi tinggi.</span>
                )}
                {(Math.abs((imageDimensions.width / imageDimensions.height) - HERO_ASPECT_RATIO) > 0.1) && (
                  <span className="block">Rasio berbeda dari banner 2,27:1, jadi sebagian gambar akan terpotong di beranda.</span>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-semibold text-ink-muted">Judul tampilan</span>
                <input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} maxLength={255} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-semibold text-ink-muted">Deskripsi tampilan</span>
                <textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength={1000} rows={2} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-muted">Teks alternatif gambar</span>
                <input required value={form.alt_text} onChange={(event) => setForm((current) => ({ ...current, alt_text: event.target.value }))} maxLength={255} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-muted">Urutan tampil</span>
                <input type="number" min="0" max="999" value={form.display_order} onChange={(event) => setForm((current) => ({ ...current, display_order: Number(event.target.value) }))} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input type="checkbox" checked={form.is_published} onChange={(event) => setForm((current) => ({ ...current, is_published: event.target.checked }))} className="h-4 w-4 rounded border-line text-brand-700 focus:ring-brand-600" />
              Tampilkan di beranda publik
            </label>
            {formError && <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-3 py-2 text-sm text-civic-danger">{formError}</p>}
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <button type="button" disabled={submitting} onClick={closeForm} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-subtle">Batal</button>
              <button type="submit" disabled={submitting} className="rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{submitting ? 'Menyimpan...' : 'Simpan Slide'}</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-slide-title" className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-2xl">
            <h3 id="delete-slide-title" className="text-lg font-bold text-ink">Hapus slide beranda?</h3>
            <p className="text-sm text-ink-muted">Gambar “{deleteTarget.title || deleteTarget.alt_text}” akan dihapus dan tidak lagi ditampilkan.</p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink">Batal</button>
              <button type="button" disabled={deleting} onClick={confirmDelete} className="rounded-xl bg-civic-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{deleting ? 'Menghapus...' : 'Hapus'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
