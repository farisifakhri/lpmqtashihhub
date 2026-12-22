import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '@/components/ui/toast';

/** Muat data untuk `key`; jawaban permintaan lama diabaikan bila key sudah berganti. */
export function useLoad(loader, key = '') {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const request = useRef(0);
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });

  const reload = useCallback(async () => {
    const current = ++request.current;
    setState(previous => ({ ...previous, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      if (current === request.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (current === request.current) setState({ data: null, error: error.message, loading: false });
    }
  }, []);
  useEffect(() => {
    reload();
    return () => { request.current += 1; };
  }, [reload, key]);
  const setData = useCallback(data => setState({ data, error: null, loading: false }), []);
  return { ...state, reload, setData };
}

/** Jalankan perubahan data: kunci tombol selama proses, toast hasilnya. Mengembalikan hasil, atau undefined bila gagal. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (fn, message) => {
    setBusy(true);
    try {
      const result = (await fn()) ?? true;
      if (message) showToast(message, 'success');
      return result;
    } catch (error) {
      showToast(error.message || 'Permintaan belum dapat diproses.');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
