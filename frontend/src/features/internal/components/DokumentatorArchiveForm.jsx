import React, { useState } from 'react';
import { AlertCircle, Check, CheckCircle2, ClipboardList, MapPin, Sparkles } from 'lucide-react';
import { documentationApi } from '@/api/documentation.api';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/toast';

const QUALITY_OPTIONS = [
  { value: 'SANGAT_BAIK', label: 'Sangat Baik' },
  { value: 'BAIK', label: 'Baik' },
  { value: 'CUKUP', label: 'Cukup' },
  { value: 'KURANG', label: 'Kurang / Perlu Perhatian' },
];

const surveyFrom = (s) => ({
  print_quality: s?.print_quality || s?.mushaf_print_quality || 'BAIK',
  paper_quality: s?.paper_quality || 'BAIK',
  binding_quality: s?.binding_quality || 'BAIK',
  font_clarity: s?.font_clarity || 'BAIK',
  cover_finishing: s?.cover_finishing || 'BAIK',
  notes: s?.overall_notes || s?.notes || '',
});

// Formulir verifikasi dokumentasi, lokasi arsip, dan survei mutu. Remount (key) per naskah agar state ikut arsip tersimpan.
export const DokumentatorArchiveForm = ({ registrationId, archive, exemplarReceived = false, onSaved }) => {
  const loc = archive?.storage_location;
  const [hasMasterDoc, setHasMasterDoc] = useState(archive ? Boolean(archive.has_master_documentation) : null);
  const [has5Exemplars, setHas5Exemplars] = useState(archive ? Boolean(archive.has_received_5_exemplars) || exemplarReceived : (exemplarReceived || null));
  const [cabinet, setCabinet] = useState(loc?.cabinet || '');
  const [shelf, setShelf] = useState(loc?.shelf || loc?.rack || '');
  const [archiveCode, setArchiveCode] = useState(loc?.archive_code || loc?.archive_box || '');
  const [storageNotes, setStorageNotes] = useState(loc?.notes || '');
  const [survey, setSurvey] = useState(() => surveyFrom(archive?.survey));
  const [saving, setSaving] = useState(false);

  const isBothYes = hasMasterDoc === true && has5Exemplars === true;

  // Tombol simpan hanya muncul bila isian berbeda dari yang terakhir tersimpan
  const snapshot = JSON.stringify({ hasMasterDoc, has5Exemplars, cabinet, shelf, archiveCode, storageNotes, survey });
  const [savedSnapshot, setSavedSnapshot] = useState(() => (archive ? snapshot : null));
  const isSaved = savedSnapshot !== null;
  const isDirty = snapshot !== savedSnapshot;

  const handleSaveArchive = async (e) => {
    e.preventDefault();
    if (hasMasterDoc === null || has5Exemplars === null) {
      showToast('Harap jawab kedua pertanyaan konfirmasi dokumentasi dan 5 eksemplar.', 'warning');
      return;
    }

    if (isBothYes && (!cabinet.trim() || !shelf.trim() || !archiveCode.trim())) {
      showToast('Karena kedua syarat terpenuhi, lokasi arsip (Lemari, Rak, Kode Berkas) wajib diisi.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await documentationApi.saveDocumentationArchive(registrationId, {
        has_master_documentation: hasMasterDoc,
        has_received_5_exemplars: has5Exemplars,
        ...(isBothYes
          ? {
              storage_location: {
                cabinet: cabinet.trim(),
                shelf: shelf.trim(),
                archive_code: archiveCode.trim(),
                ...(storageNotes.trim() ? { notes: storageNotes.trim() } : {}),
              },
            }
          : {}),
        survey: {
          print_quality: survey.print_quality,
          paper_quality: survey.paper_quality,
          binding_quality: survey.binding_quality,
          font_clarity: survey.font_clarity,
          cover_finishing: survey.cover_finishing,
          ...(survey.notes?.trim() ? { notes: survey.notes.trim() } : {}),
        },
      });

      setSavedSnapshot(snapshot);
      showToast('Dokumentasi arsip dan survei mutu mushaf berhasil disimpan!', 'success');
      await onSaved?.();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan arsip dokumentasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveArchive} className="bg-surface rounded-xl shadow-sm border border-line p-5 space-y-6">
      <div className="border-b border-line pb-3 flex items-center gap-2">
        <ClipboardList className="w-5 h-5 text-brand-fg" />
        <h3 className="font-bold text-base text-ink">
          Formulir Verifikasi Dokumentasi & Evaluasi Mutu
        </h3>
      </div>

      {/* Dua Pertanyaan Wajib Dokumentator */}
      <div className="space-y-4 bg-surface-subtle p-4 rounded-xl border border-line">
        {/* Pertanyaan 1 */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-ink">
            1. Apakah dokumentasi terhadap mushaf master ini sudah ada? <span className="text-civic-danger">*</span>
          </label>
          <div className="flex items-center gap-6">
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="radio"
                name="has_master_doc"
                checked={hasMasterDoc === true}
                onChange={() => setHasMasterDoc(true)}
                className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
              />
              <span>Ya, sudah ada</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="radio"
                name="has_master_doc"
                checked={hasMasterDoc === false}
                onChange={() => setHasMasterDoc(false)}
                className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
              />
              <span>Tidak / Belum ada</span>
            </label>
          </div>
        </div>

        {/* Pertanyaan 2 */}
        <div className="space-y-2 pt-2 border-t border-line">
          <label className="block text-sm font-semibold text-ink">
            2. Apakah sudah menerima 5 eksemplar dari penerbit? <span className="text-civic-danger">*</span>
          </label>
          <div className="flex items-center gap-6">
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="radio"
                name="has_5_exemplars"
                checked={has5Exemplars === true}
                onChange={() => setHas5Exemplars(true)}
                className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
              />
              <span>Ya, sudah menerima 5 eksemplar</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="radio"
                name="has_5_exemplars"
                checked={has5Exemplars === false}
                onChange={() => setHas5Exemplars(false)}
                className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
              />
              <span>Tidak / Belum diterima</span>
            </label>
          </div>
        </div>
      </div>

      {/* Lokasi Penyimpanan Arsip (Muncul HANYA jika KEDUA pertanyaan YA) */}
      {isBothYes ? (
        <div className="p-4 bg-civic-successSoft border border-civic-successLine rounded-xl space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 text-civic-success font-semibold text-sm">
            <MapPin className="w-4 h-4 text-civic-success" />
            <span>Alokasi Lokasi Tempat Penyimpanan Berkas & Deposit Mushaf Fisik</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Tempat Lemari <span className="text-civic-danger">*</span>
              </label>
              <input
                type="text"
                placeholder="Misal: Lemari A, Lemari 02"
                value={cabinet}
                onChange={(e) => setCabinet(e.target.value)}
                required={isBothYes}
                className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Nomor / Baris Rak <span className="text-civic-danger">*</span>
              </label>
              <input
                type="text"
                placeholder="Misal: Rak 3, Tingkat 1"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                required={isBothYes}
                className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Nomor / Kode Berkas <span className="text-civic-danger">*</span>
              </label>
              <input
                type="text"
                placeholder="Misal: ARSIP-2026-M042"
                value={archiveCode}
                onChange={(e) => setArchiveCode(e.target.value)}
                required={isBothYes}
                className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              Catatan Khusus Tempat Penyimpanan (Opsional)
            </label>
            <input
              type="text"
              placeholder="Contoh: Disimpan dalam boks arsip nomor 12 bersama mushaf master"
              value={storageNotes}
              onChange={(e) => setStorageNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="p-3.5 bg-surface-subtle border border-dashed border-line rounded-lg text-xs text-ink-muted flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-ink-muted shrink-0" />
          <span>Formulir lemari dan rak penyimpanan arsip akan terbuka otomatis apabila kedua pertanyaan di atas dijawab <strong>"Ya"</strong>.</span>
        </div>
      )}

      {/* Survei Mutu Mushaf Sesuai Standar Tashih.go.id */}
      <div className="space-y-4 pt-2 border-t border-line">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-brand-fg" />
          <h4 className="font-bold text-sm text-ink">
            Survei Mutu Mushaf Fisik (Format Resmi Tashih.go.id)
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* 1. Cetak Huruf & Tinta */}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              1. Mutu Cetak Huruf & Kepekatan Tinta
            </label>
            <select
              value={survey.print_quality}
              onChange={(e) => setSurvey({ ...survey, print_quality: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* 2. Mutu Kertas */}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              2. Mutu Kertas Mushaf (Ketebalan & Warna)
            </label>
            <select
              value={survey.paper_quality}
              onChange={(e) => setSurvey({ ...survey, paper_quality: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* 3. Mutu Jilid & Jahitan */}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              3. Mutu Jilid & Jahitan Punggung Mushaf
            </label>
            <select
              value={survey.binding_quality}
              onChange={(e) => setSurvey({ ...survey, binding_quality: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* 4. Kejelasan Tanda Baca */}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              4. Kejelasan Tanda Baca & Rasm Standar
            </label>
            <select
              value={survey.font_clarity}
              onChange={(e) => setSurvey({ ...survey, font_clarity: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* 5. Finishing Cover */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink mb-1">
              5. Penyelesaian Cover / Hardcover Finishing
            </label>
            <select
              value={survey.cover_finishing}
              onChange={(e) => setSurvey({ ...survey, cover_finishing: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink mb-1">
            Catatan Evaluasi / Rekomendasi Mutu Dokumentator
          </label>
          <textarea
            rows={3}
            placeholder="Tuliskan catatan teknis hasil pemeriksaan fisik dan deposit 5 eksemplar..."
            value={survey.notes}
            onChange={(e) => setSurvey({ ...survey, notes: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
          />
        </div>
      </div>

      {/* Tombol Simpan */}
      <div className="pt-4 border-t border-line flex items-center justify-end gap-3">
        {isDirty || saving ? (
          <Button
            type="submit"
            variant="primary"
            disabled={saving}
            className="flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Menyimpan...' : isSaved ? 'Simpan Perubahan' : 'Simpan Dokumentasi & Arsip'}
          </Button>
        ) : (
          <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-civic-success">
            <CheckCircle2 className="w-4 h-4" />
            Arsip tersimpan — ubah isian untuk memperbarui
          </span>
        )}
      </div>
    </form>
  );
};
