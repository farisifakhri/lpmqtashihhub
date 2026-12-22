/**
 * Bentuk pratinjau tautan naskah kiriman penerbit. Google Drive & YouTube menolak iframe untuk URL biasa,
 * jadi diubah ke URL sematan resminya. Null = tidak bisa disematkan, buka di tab baru.
 */
export const getLinkPreview = (value) => {
  let url;
  try {
    url = new URL(value?.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;

  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const idOf = (pattern) => url.pathname.match(pattern)?.[1];

  if (host === 'drive.google.com') {
    const folderId = idOf(/\/folders\/([\w-]+)/);
    if (folderId) return { kind: 'iframe', src: `https://drive.google.com/embeddedfolderview?id=${folderId}#list` };
    const fileId = idOf(/\/file\/(?:u\/\d+\/)?d\/([\w-]+)/) || url.searchParams.get('id');
    if (!fileId) return null;
    const key = url.searchParams.get('resourcekey');
    return {
      kind: 'iframe',
      src: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview${key ? `?resourcekey=${encodeURIComponent(key)}` : ''}`,
    };
  }

  if (host === 'youtube.com' || host === 'youtu.be') {
    const videoId = host === 'youtu.be'
      ? idOf(/^\/([\w-]+)/)
      : url.searchParams.get('v') || idOf(/^\/(?:embed|shorts|live)\/([\w-]+)/);
    if (videoId) return { kind: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}` };
    const list = url.searchParams.get('list');
    return list ? { kind: 'iframe', src: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(list)}` } : null;
  }

  if (/\.(mp3|m4a|aac|wav|ogg|opus)$/i.test(url.pathname)) return { kind: 'audio', src: url.href };
  if (/\.(mp4|webm)$/i.test(url.pathname)) return { kind: 'video', src: url.href };
  return null;
};
