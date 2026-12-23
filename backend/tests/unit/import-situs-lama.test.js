import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanArticle, parseList } from '../../scripts/import-situs-lama.js';

test('daftar situs lama dibaca dengan judul dan alamat yang utuh', () => {
  const html = `<td class="text-center">1</td><td>
    SOP Pendaftaran Mushaf Al-Qur&#039;an
    </td><td class="text-center"> <a href="https://x.id/sop/read/al-qur&#039;an" class="b">Lihat</a>`;
  assert.deepEqual(parseList(html), [{ title: "SOP Pendaftaran Mushaf Al-Qur'an", url: "https://x.id/sop/read/al-qur'an" }]);
});

test('sisa Word, huruf rusak, dan paragraf kosong dibuang tanpa menghilangkan isi', () => {
  const html = `<section class="text"><p class="MsoNormal" align="center"><!--[if gte mso 9]><xml><w:View>Normal</w:View></xml><![endif]--><b>SIARAN PERS</b></p>`
    + `<p>nama â€\u009dAnnurâ€\u009d</p><p><font><br></font></p><p><img src="a.jpg">Â&nbsp;</p><!--[if gte mso 9]> <w:Lsd</section>`;
  assert.equal(cleanArticle(html), '<p style="text-align:center"><b>SIARAN PERS</b></p><p>nama ”Annur”</p><p><img src="a.jpg">&nbsp;</p>');
});

test('halaman tanpa isi artikel ditolak', () => {
  assert.throws(() => cleanArticle('<main></main>'), /tidak ditemukan/);
});
