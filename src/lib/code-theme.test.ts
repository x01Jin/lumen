import assert from 'node:assert/strict';
import test from 'node:test';
import { DomUtils, parseDocument } from 'htmlparser2';
import {
  estimateReadingTime,
  formatChapterCodeFileName,
  highlightCodeThemeProse,
  isSceneBreakText,
  slugifyCodeSegment,
} from './code-theme';

function textOf(html: string): string {
  return DomUtils.textContent(parseDocument(html));
}

test('code theme highlighting preserves the chapter text exactly', () => {
  const html =
    '<p>At 7 o\'clock, Ren said, "The harbor—1842&#8212;is quiet." <em>Seven minutes owed.</em></p>' +
    '<p>Lanterns don\'t lie, and neither do we.</p>';
  const out = highlightCodeThemeProse(html);
  assert.equal(textOf(out), textOf(html));
});

test('code theme highlighting adds syntax categories without touching tags or attributes', () => {
  const html =
    '<p class="lead" title="if this stays untouched">When Ren said, "Seven minutes," the clock stopped at 1842.</p>';
  const out = highlightCodeThemeProse(html);
  assert.match(out, /<p class="lead" title="if this stays untouched">/);
  assert.match(out, /<span class="lumen-tok lumen-tok-control">When<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-type">Ren<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-function">said<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-string">"Seven minutes,"<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-number">1842<\/span>/);
  assert.match(out, /> the clock stopped at </);
  assert.doesNotMatch(out, /title="[^"]*<span/);
});

test('curly dialogue and apostrophes are distinguished', () => {
  const out = highlightCodeThemeProse('<p>“Don’t go,” whispered Mira. It’s the keeper’s key.</p>');
  assert.match(out, /<span class="lumen-tok lumen-tok-string">“Don’t go,”<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-function">whispered<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-type">Mira<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-builtin">It’s<\/span> the keeper’s key\./);
  // Possessive apostrophes are never treated as opening dialogue strings.
  assert.doesNotMatch(out, /<span class="lumen-tok lumen-tok-string">[^<]*keeper/);
});

test('preformatted code blocks and entities are left untouched', () => {
  const html =
    '<p>if the door is &quot;open&quot; &amp; unlocked</p><pre><code>const ifDoor = "if";</code></pre>';
  const out = highlightCodeThemeProse(html);
  assert.match(out, /<pre><code>const ifDoor = "if";<\/code><\/pre>$/);
  assert.match(out, /&quot;open&quot; &amp; unlocked/);
  assert.equal(textOf(out), textOf(html));
});

test('inline markup keeps quoted strings coloured across the element boundary', () => {
  const out = highlightCodeThemeProse('<p>"You are <em>late</em>," she said.</p>');
  assert.match(out, /<span class="lumen-tok lumen-tok-string">"You are <\/span>/);
  assert.match(out, /<em><span class="lumen-tok lumen-tok-string">late<\/span><\/em>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-string">,"<\/span>/);
  assert.equal(textOf(out), textOf('<p>"You are <em>late</em>," she said.</p>'));
});

test('code theme storage keywords, scene dividers, filenames and reading time helpers work', () => {
  const out = highlightCodeThemeProse('<p>Stepping from the archway into a new corridor, nothing stirred.</p>');
  assert.match(out, /<span class="lumen-tok lumen-tok-storage">from<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-storage">into<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-storage">new<\/span>/);
  assert.match(out, /<span class="lumen-tok lumen-tok-storage">nothing<\/span>/);
  assert.equal(textOf(out), 'Stepping from the archway into a new corridor, nothing stirred.');

  assert.equal(isSceneBreakText('---'), true);
  assert.equal(isSceneBreakText('* * *'), true);
  assert.equal(isSceneBreakText('Normal prose.'), false);

  assert.equal(slugifyCodeSegment('Chronicles of the Clockwork Observatory'), 'chronicles-of-the-clockwork-obse');
  assert.equal(formatChapterCodeFileName({ name: 'Chapter 1: Dawn', number: 1 }), 'chapter-01.ts');
  assert.equal(formatChapterCodeFileName({ name: 'Prologue: Fog', number: null }), 'prologue-fog.ts');

  const est = estimateReadingTime('<p>' + 'word '.repeat(470) + '</p>');
  assert.equal(est.words, 470);
  assert.equal(est.minutes, 2);
});
