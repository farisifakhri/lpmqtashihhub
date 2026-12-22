import { describe, expect, it } from 'vitest';
import { getLinkPreview } from './link-preview';

describe('getLinkPreview', () => {
  it.each([
    ['https://drive.google.com/file/d/abc_1-2/view?usp=sharing', 'iframe', 'https://drive.google.com/file/d/abc_1-2/preview'],
    ['https://drive.google.com/open?id=abc', 'iframe', 'https://drive.google.com/file/d/abc/preview'],
    ['https://drive.google.com/drive/u/0/folders/fold1?usp=sharing', 'iframe', 'https://drive.google.com/embeddedfolderview?id=fold1#list'],
    ['https://www.youtube.com/watch?v=vid1&t=3s', 'iframe', 'https://www.youtube.com/embed/vid1'],
    ['https://youtu.be/vid1?si=x', 'iframe', 'https://www.youtube.com/embed/vid1'],
    ['https://youtube.com/playlist?list=PL1', 'iframe', 'https://www.youtube.com/embed/videoseries?list=PL1'],
    ['https://contoh.id/juz-1.MP3', 'audio', 'https://contoh.id/juz-1.MP3'],
    ['https://contoh.id/juz-1.mp4', 'video', 'https://contoh.id/juz-1.mp4'],
  ])('%s', (link, kind, src) => {
    expect(getLinkPreview(link)).toEqual({ kind, src });
  });

  it.each([
    undefined, '', 'bukan url', 'javascript:alert(1)', 'http://contoh.id/a.mp3',
    'https://play.google.com/store/apps/details?id=x', 'https://drive.google.com.jahat.id/file/d/abc/view',
  ])('tidak menyematkan %s', (link) => {
    expect(getLinkPreview(link)).toBeNull();
  });
});
