import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { surveyApi } from '@/api/survey.api';
import { DateRangeField } from '@/features/information/DateRangeField';
import { SurveyListTab } from './SurveyListTab';
import { UnsurTab } from './UnsurTab';
import { KindTab } from './KindTab';
import { QuestionBankTab } from './QuestionBankTab';
import { SurveySetupView, ResponsesView, RespondentsView, ReportView } from './SurveyViews';
import { inputClass } from './survey-constants';

// Sub-menu sidebar Survei → ?tab=… (mengikuti susunan menu Survey di sistem lama).
export const SURVEY_VIEWS = {
  survei: { title: 'Nama Survei', subtitle: 'Tambahkan topik survei dan statusnya. Survei berstatus Aktif dapat diisi penerbit.' },
  jenis: { title: 'Jenis Survei', subtitle: 'Jenis survei (IKM, IPAK, IPKP, …) beserta label mutu dan tampilannya di landing page.' },
  unsur: { title: 'Nama Unsur', subtitle: 'Unsur penilaian yang dipakai ulang di semua survei.' },
  pertanyaan: { title: 'Pertanyaan Survei', subtitle: 'Bank pertanyaan beserta opsi jawaban bernilai 1–4.' },
  pemilihan: { title: 'Pemilihan Survei', subtitle: 'Susun pertanyaan per unsur untuk survei yang dipilih.', perSurvey: SurveySetupView },
  jawaban: { title: 'Jawaban Survei', subtitle: 'Jawaban yang masuk per responden.', perSurvey: ResponsesView },
  responden: { title: 'Responden Survei', subtitle: 'Profil responden: jenis kelamin, usia, pendidikan, pekerjaan.', perSurvey: RespondentsView },
  laporan: { title: 'Laporan Survei', subtitle: 'Nilai per unsur, indeks, dan mutu pelayanan.', perSurvey: ReportView },
};

function SurveyPicker({ value, onChange, showDateFilter = false, from = '', to = '', onApplyDate }) {
  const [surveys, setSurveys] = useState([]);
  const [range, setRange] = useState({ from, to });

  useEffect(() => {
    setRange({ from, to });
  }, [from, to]);

  useEffect(() => { surveyApi.listSurveys().then((r) => setSurveys(r.data || [])).catch(() => {}); }, []);

  if (!showDateFilter) {
    return (
      <div className="rounded-xl border border-line bg-white p-4">
        <label htmlFor="survey-picker" className="block text-[13px] font-semibold text-ink mb-1.5">Nama Survei</label>
        <select id="survey-picker" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Pilih nama survei…</option>
          {surveys.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onApplyDate?.(range);
      }}
      className="grid gap-3 rounded-xl border border-line bg-white p-4 md:grid-cols-[2fr_1fr_auto] md:items-end"
    >
      <div>
        <label htmlFor="survey-picker" className="block text-[13px] font-semibold text-ink mb-1.5">Nama Survei</label>
        <select id="survey-picker" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Pilih nama survei…</option>
          {surveys.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="text-[13px] font-semibold text-ink">
        <label htmlFor="admin-survey-date-range">Tanggal</label>
        <DateRangeField
          id="admin-survey-date-range"
          from={range.from}
          to={range.to}
          onChange={(nextRange) => {
            setRange(nextRange);
            // Saat tombol "Semua waktu" dipilih, langsung muat ulang seluruh periode bila filter aktif sebelumnya
            if (!nextRange.from && !nextRange.to && (from || to) && value) {
              onApplyDate?.(nextRange);
            }
          }}
        />
      </div>
      <Button type="submit" disabled={!value}>
        Lihat Laporan
      </Button>
    </form>
  );
}

export function SurveyManagementPage() {
  const [params, setParams] = useSearchParams();
  const tab = SURVEY_VIEWS[params.get('tab')] ? params.get('tab') : 'survei';
  const surveyId = params.get('survey') || '';
  const from = tab === 'laporan' ? (params.get('from') || '') : '';
  const to = tab === 'laporan' ? (params.get('to') || '') : '';
  const view = SURVEY_VIEWS[tab];

  // Tanpa ?tab, tampilkan Nama Survei dan tandai sub-menunya aktif di sidebar.
  useEffect(() => {
    if (params.get('tab') !== tab) setParams({ tab }, { replace: true });
  }, [params, tab, setParams]);

  const go = (nextTab, id, dateRange = {}) => {
    const next = { tab: nextTab };
    if (id) next.survey = id;
    if (nextTab === 'laporan') {
      if (dateRange.from) next.from = dateRange.from;
      if (dateRange.to) next.to = dateRange.to;
    }
    setParams(next);
  };
  const PerSurvey = view.perSurvey;

  return (
    <main className="mx-auto max-w-7xl space-y-5 pb-12">
      <PageHeader
        breadcrumbs={[{ label: 'Tata Kelola Sistem' }, { label: 'Survei' }, { label: view.title }]}
        title={view.title}
        subtitle={view.subtitle}
      />

      {tab === 'survei' && <SurveyListTab onOpen={(id) => go('pemilihan', id)} />}
      {tab === 'jenis' && <KindTab />}
      {tab === 'unsur' && <UnsurTab />}
      {tab === 'pertanyaan' && <QuestionBankTab />}
      {PerSurvey && (
        <>
          <SurveyPicker
            value={surveyId}
            onChange={(id) => go(tab, id, { from, to })}
            showDateFilter={tab === 'laporan'}
            from={from}
            to={to}
            onApplyDate={(nextRange) => go(tab, surveyId, nextRange)}
          />
          {surveyId
            ? <PerSurvey key={`${surveyId}-${from}-${to}`} surveyId={surveyId} from={from} to={to} />
            : <EmptyState title="Pilih survei" description="Pilih nama survei di atas untuk menampilkan datanya." />}
        </>
      )}
    </main>
  );
}
