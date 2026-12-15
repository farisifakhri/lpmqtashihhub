import { useEffect, useState } from 'react';
import { verificationApi } from '@/api/verification.api';

export function useInspection(id, onLoaded, fallbackRegistrationId = null) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      let res;
      try {
        res = await verificationApi.getAssignmentDetail(id);
      } catch (primaryError) {
        if (primaryError?.status !== 404 || !fallbackRegistrationId || fallbackRegistrationId === id) {
          throw primaryError;
        }
        res = await verificationApi.getAssignmentDetail(fallbackRegistrationId);
      }
      if (res?.data) {
        setDetail(res.data);
        await onLoaded(res.data);
      }
    } catch (err) {
      setError(err.message || 'Gagal memuat detail pemeriksaan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id, fallbackRegistrationId]);

  return { detail, setDetail, loading, error, setError, fetchDetail };
}
