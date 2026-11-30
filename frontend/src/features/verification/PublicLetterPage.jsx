import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { OriginalLetterViewer } from './OriginalLetterViewer';
import { LetterCompare } from './LetterDiffReport';

const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** Tujuan QR pada setiap surat: menampilkan surat asli dan membandingkannya dengan surat yang dipegang pembaca. */
export default function PublicLetterPage() {
  const { token } = useParams();
  const [original, setOriginal] = useState(null);
  return (
    <main className="min-h-screen bg-surface-subtle px-4 py-10 text-ink">
      <article className="mx-auto max-w-5xl space-y-6 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <header className="flex items-start gap-3">
          <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-brand-700" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-fg">LPMQ Kementerian Agama RI</p>
            <h1 className="mt-1 text-2xl font-bold">Surat asli</h1>
            <p className="mt-1 text-sm text-ink-muted">Surat di bawah dibuat dari data resmi sistem saat halaman ini dibuka. Unggah surat yang Anda pegang untuk melihat apakah ada bagian yang diubah.</p>
          </div>
        </header>
        {original && <LetterCompare original={original} />}
        <OriginalLetterViewer src={`${base}/public/surat/${encodeURIComponent(token)}`} onLoad={setOriginal} />
      </article>
    </main>
  );
}
