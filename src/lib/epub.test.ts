import test from 'node:test';
import assert from 'node:assert/strict';
import { generateEpub3, parseEpubArchive } from './epub';

test('EPUB 3 export and import round-trip preserves metadata, chapters, cover, and images', async () => {
  const samplePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const images = new Map<string, { data: Uint8Array; mimeType: string }>();
  images.set('lumen-img://ch:1:img:0', { data: samplePng, mimeType: 'image/png' });

  const bytes = await generateEpub3({
    title: 'Clockwork Observatory',
    author: 'Kenji Takahashi',
    summary: 'An archive of stolen minutes.',
    cover: { data: samplePng, mimeType: 'image/png' },
    images,
    chapters: [
      {
        id: 1,
        title: 'The Seventh Minute',
        number: 1,
        html: '<p>Rain arrived in Veridia.</p><img src="lumen-img://ch:1:img:0" alt="Plate"/>',
      },
      {
        id: 2,
        title: 'Chapter 2: Lanterns',
        number: 2,
        html: '<p>Amber glass lanterns drifted down the canal.</p>',
      },
    ],
  });

  assert.ok(bytes.byteLength > 200);

  const imported = await parseEpubArchive(bytes);
  assert.equal(imported.title, 'Clockwork Observatory');
  assert.equal(imported.author, 'Kenji Takahashi');
  assert.equal(imported.summary, 'An archive of stolen minutes.');
  assert.ok(imported.cover);
  assert.equal(imported.chapters.length, 2);
  assert.equal(imported.chapters[0].name, 'Chapter 1: The Seventh Minute');
  assert.ok(imported.chapters[0].html.includes('Rain arrived in Veridia.'));
  assert.ok(imported.chapters[0].html.includes('lumen-img://'));
  assert.equal(imported.chapters[1].name, 'Chapter 2: Lanterns');
  assert.ok(imported.images.length >= 1);
});

test('EPUB metadata is decoded exactly once and chapter labels are plain text', async () => {
  const title = 'Lanterns &amp; <script> literal';
  const summary = 'A <b>bold-looking</b> summary, literally.';
  const bytes = await generateEpub3({
    title,
    author: 'Jin & Mira',
    summary,
    chapters: [
      { id: 1, title: 'First <em>chapter</em>', number: null, html: '<p>Body</p>' },
    ],
  });

  const imported = await parseEpubArchive(bytes);
  assert.equal(imported.title, title);
  assert.equal(imported.author, 'Jin & Mira');
  assert.equal(imported.summary, summary);
  assert.equal(imported.chapters[0].name, 'First <em>chapter</em>');
});
