// Antrean pemeriksaan lapangan di perangkat (IndexedDB): foto dan isian tetap ada walau halaman ditutup atau sinyal hilang.
import { fileApi } from '@/api/file.api';
import { supervisionApi } from '@/api/supervision.api';

const STORE = 'pemeriksaan';

function transaction(mode, work) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lpmq-pengawasan', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'client_key' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); resolve(request.result); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

export const saveInspection = item => transaction('readwrite', store => store.put(item));
export const removeInspection = key => transaction('readwrite', store => store.delete(key));
/** Hanya antrean milik akun yang masuk: ponsel bisa dipakai bergantian. */
export const listInspections = async (userId, activityId) => (await transaction('readonly', store => store.getAll()))
  .filter(item => item.user_id === userId && item.activity_id === activityId);

/** Kirim satu antrean. ID berkas disimpan setelah terunggah agar kiriman ulang tidak mengunggah dari awal. */
export async function sendQueuedInspection(item, { files = fileApi, api = supervisionApi, save = saveInspection, remove = removeInspection } = {}) {
  let current = item;
  while (current.photos.length) {
    const [photo, ...rest] = current.photos;
    const stored = await files.upload(photo);
    current = { ...current, photos: rest, file_ids: [...current.file_ids, stored.id] };
    await save(current);
  }
  await api.sendInspection(current.activity_id, { ...current.data, client_key: current.client_key, file_ids: current.file_ids });
  await remove(current.client_key);
}
