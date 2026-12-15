import { useEffect, useRef, useState } from 'react';
import { registrationApi } from '@/api/registration.api';

// SLA kartu (hari berjalan, status tenggat) dihitung server saat dimuat; segarkan berkala agar tetap hidup.
export const DISTRIBUTION_REFRESH_MS = 60000;

export function useDistributionQueues(hubStage) {
  const [waitingDistRegistrations, setWaitingDistRegistrations] = useState([]);
  const [inProgressRegistrations, setInProgressRegistrations] = useState([]);
  const [readyForSttRegistrations, setReadyForSttRegistrations] = useState([]);
  const [distLoading, setDistLoading] = useState(false);
  const inFlight = useRef(false);

  // silent: penyegaran latar belakang tanpa spinner agar kartu tidak berkedip.
  const loadQueues = async (silent = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    if (!silent) setDistLoading(true);
    try {
      const [waitingRes, progressRes, readySttRes, issuedSttRes] = await Promise.all([
        registrationApi.listRegistrations({ status: 'WAITING_DISTRIBUTION', limit: 100 }),
        registrationApi.listRegistrations({ status: 'TASHIH_IN_PROGRESS', limit: 100 }),
        registrationApi.listRegistrations({ status: 'READY_FOR_STT', limit: 100 }),
        registrationApi.listRegistrations({ status: 'STT_ISSUED', limit: 50 }),
      ]);
      if (waitingRes?.data) setWaitingDistRegistrations(Array.isArray(waitingRes.data) ? waitingRes.data : waitingRes.data.items || []);
      if (progressRes?.data) setInProgressRegistrations(Array.isArray(progressRes.data) ? progressRes.data : progressRes.data.items || []);

      const readyItems = Array.isArray(readySttRes?.data) ? readySttRes.data : (readySttRes?.data?.items || []);
      const issuedItems = Array.isArray(issuedSttRes?.data) ? issuedSttRes.data : (issuedSttRes?.data?.items || []);
      const combined = [...readyItems, ...issuedItems];
      const seen = new Set();
      const uniqueStt = combined.filter((item) => {
        if (!item?.id || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      setReadyForSttRegistrations(uniqueStt);
    } catch {
      // Keep the last successful queue while the operator retries.
    } finally {
      inFlight.current = false;
      if (!silent) setDistLoading(false);
    }
  };

  const fetchDistributionData = () => loadQueues(false);

  useEffect(() => {
    loadQueues(false);
  }, [hubStage]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') loadQueues(true);
    };
    const timer = setInterval(refreshIfVisible, DISTRIBUTION_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, []);

  return { waitingDistRegistrations, inProgressRegistrations, readyForSttRegistrations, distLoading, fetchDistributionData };
}
