import type {
  NovelItem,
  PluginFilters,
  PluginSettingDef,
  SourceNovel,
} from '../types';

function makeCoverSvg(
  title: string,
  subtitle: string,
  bgTop: string,
  bgBottom: string,
  accent: string
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = title.split(' ');
  const mid = Math.ceil(lines.length / 2);
  const line1 = esc(lines.slice(0, mid).join(' '));
  const line2 = esc(lines.slice(mid).join(' '));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="600" viewBox="0 0 420 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
  </defs>
  <rect width="420" height="600" fill="url(#g)"/>
  <rect x="24" y="24" width="372" height="552" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.5"/>
  <circle cx="210" cy="215" r="78" fill="none" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.5"/>
  <circle cx="210" cy="215" r="54" fill="${accent}" fill-opacity="0.14"/>
  <line x1="90" y1="365" x2="330" y2="365" stroke="${accent}" stroke-opacity="0.45" stroke-width="1"/>
  <text x="210" y="420" text-anchor="middle" fill="#f8fafc" font-family="Georgia, serif" font-size="28" font-weight="700">${line1}</text>
  <text x="210" y="456" text-anchor="middle" fill="#f8fafc" font-family="Georgia, serif" font-size="28" font-weight="700">${line2}</text>
  <text x="210" y="512" text-anchor="middle" fill="${accent}" font-family="system-ui, sans-serif" font-size="13" letter-spacing="2.5">${esc(subtitle.toUpperCase())}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_ILLUSTRATION_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 640 320">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1e293b"/>
        <stop offset="100%" stop-color="#334155"/>
      </linearGradient>
    </defs>
    <rect width="640" height="320" fill="url(#sky)"/>
    <circle cx="480" cy="92" r="36" fill="#fde68a" opacity="0.9"/>
    <polygon points="0,320 140,175 290,320" fill="#0f172a"/>
    <polygon points="180,320 360,130 560,320" fill="#1e293b"/>
    <polygon points="390,320 530,195 640,320" fill="#0f172a"/>
    <rect x="298" y="106" width="16" height="58" fill="#cbd5e1"/>
    <circle cx="306" cy="100" r="8" fill="#f59e0b"/>
    <text x="320" y="294" text-anchor="middle" fill="#cbd5e1" font-family="Georgia, serif" font-size="14">Plate I: The Clockwork Observatory at Dusk</text>
  </svg>`
)}`;

interface DemoChapterData {
  name: string;
  path: string;
  chapterNumber: number;
  releaseTime: string;
  html: string;
}

interface DemoNovelData extends SourceNovel {
  genreList: string[];
  popularRank: number;
  latestRank: number;
  demoChapters: DemoChapterData[];
}

const DEMO_NOVELS: DemoNovelData[] = [
  {
    path: 'clockwork-observatory',
    name: 'Chronicles of the Clockwork Observatory',
    cover: makeCoverSvg(
      'Chronicles of the Clockwork Observatory',
      'K. Takahashi',
      '#1e293b',
      '#0f172a',
      '#93c5fd'
    ),
    author: 'Kenji Takahashi',
    artist: 'M. Sato',
    genres: 'Fantasy, Mystery, Steampunk, Slice of Life',
    genreList: ['Fantasy', 'Mystery', 'Steampunk', 'Slice of Life'],
    status: 'Ongoing',
    rating: 4.8,
    summary:
      'High above the fog-draped terraces of Veridia stands an observatory whose brass lenses chart not stars, but forgotten hours. When apprentice archivist Ren receives a pocket watch that runs backward by seven minutes, he uncovers a century-old ledger predicting the disappearance of the harbor bell.',
    popularRank: 1,
    latestRank: 2,
    demoChapters: [
      {
        name: 'Chapter 1: The Seventh Minute',
        path: 'clockwork-observatory/ch-1',
        chapterNumber: 1,
        releaseTime: '2026-10-02',
        html: `
          <p>Rain arrived in Veridia the way quiet guests arrive at a library: first a hush along the slate eaves, then a steady silver rhythm against the tall mullioned panes. Ren leaned closer to the workbench, adjusting the loupe over his left eye until the escapement wheel looked large enough to walk across.</p>
          <p>The pocket watch had no maker's mark. Only a hairline engraving inside the dust cover: <em>Seven minutes owed to the tide.</em></p>
          <p>---</p>
          <p>"You are winding it backward again," called Master Lin from the upper gallery, her voice echoing softly off the brass astrolabes suspended from the dome. "A timepiece remembers how you treat its mainspring."</p>
          <p>"I did not wind it at all," Ren replied, setting down his tweezers. "Look at the balance wheel. Every time the harbor bell rings the quarter hour, this dial loses exactly seven minutes and stops trembling."</p>
          <figure><img src="${DEMO_ILLUSTRATION_SVG}" alt="The Clockwork Observatory silhouetted against twilight mountains" /><figcaption>Plate I: The Observatory above Veridia Harbor</figcaption></figure>
          <p>Lin descended the spiral stair with a lantern hooked over her wrist. When she held the watch beside the brass chronometer bolted to the central pillar, even the ticking seemed to hesitate. Outside, the mist parted just long enough to reveal the empty stone cradle where the harbor bell had hung for three hundred years.</p>
          <p>Ren closed the cover with a crisp snap. Somewhere below the terraces, someone was already spending the missing minutes.</p>
        `,
      },
      {
        name: 'Chapter 2: Lanterns on the Canal',
        path: 'clockwork-observatory/ch-2',
        chapterNumber: 2,
        releaseTime: '2026-10-09',
        html: `
          <p>By dusk the canal boats carried amber glass lanterns at their prows, turning the dark water into ribbons of copper. Ren carried the observatory ledger tucked beneath his wool coat, its stitched vellum pages still smelling of linseed oil and cedar smoke.</p>
          <p>At the third stone bridge, a cartographer named Mira waited beside a stack of brass map tubes. She did not greet him with pleasantries; instead she unrolled a harbor chart drawn in iron-gall ink and pinned its corners with copper coins.</p>
          <blockquote>"Three clocks stopped last Tuesday," Mira murmured, tracing the quay with a gloved finger. "Not at noon. At seven minutes before noon. Every vessel moored along Pier Four drifted two cable-lengths seaward without a single sailor feeling the current shift."</blockquote>
          <p>Ren opened the ledger to the year 1842. The handwriting on the margin was unmistakable: the same slanted script etched inside the nameless pocket watch. Beneath a column of tidal tables, a single line had been underlined twice: <em>When the bell falls silent, check the glass foundry beneath the sluice gate.</em></p>
          <p>They folded the map as the canal lock groaned open, cold air rolling up from the stone arches like a breath held too long.</p>
        `,
      },
      {
        name: 'Chapter 3: The Glass Foundry',
        path: 'clockwork-observatory/ch-3',
        chapterNumber: 3,
        releaseTime: '2026-10-16',
        html: `
          <p>The old glassworks sat half-submerged behind the northern sluice, its brick chimneys draped in damp ivy. Inside, the annealing ovens had been cold for decades, yet a faint warmth radiated from the central floor tiles.</p>
          <p>Mira lifted her lantern. Rows of concave lenses rested in velvet-lined crates, each ground to a curvature too steep for any lighthouse or telescope. When Ren held the pocket watch near the largest lens, the second hand leaped forward, ticking with a clear, resonant chime that sounded unmistakably like a distant bronze bell.</p>
          <p>"It is not measuring time," Ren whispered. "It is focusing it."</p>
          <p>From the shadow of the brick kiln stepped a tall figure in a salt-stained coat, holding a tuning fork whose prongs hummed without ever being struck. "You are two days early, young archivist," the stranger said calmly. "Fortunately, the tide is patient."</p>
        `,
      },
      {
        name: 'Chapter 5: Resonance of Bronze',
        path: 'clockwork-observatory/ch-5',
        chapterNumber: 5,
        releaseTime: '2026-10-30',
        html: `
          <p>Notice how Chapter 4 is intentionally absent in this demo entry so Lumen's missing-chapter gap indicator can be inspected directly in the chapter list.</p>
          <p>The tuning fork's note faded into the rafters of the foundry, leaving a stillness thick enough to press against the eardrums. Ren laid the observatory ledger open across the workbench beside the concave lens, aligning the tidal arcs with the brass meridian line.</p>
          <p>"Every seven minutes the harbor loses," Ren explained, "is stored as tension inside the pendulum vault beneath the breakwater. If the vault cracks during the winter solstice tide, every clock in Veridia will reconcile at once."</p>
          <p>Mira looked from the stranger to the humming watch. "Then we do not break the lens," she said. "We return the minutes one chime at a time."</p>
        `,
      },
    ],
  },
  {
    path: 'paper-crane-tea-house',
    name: 'The Paper Crane Tea House',
    cover: makeCoverSvg(
      'The Paper Crane Tea House',
      'H. Aoyama',
      '#14532d',
      '#052e16',
      '#86efac'
    ),
    author: 'Haruka Aoyama',
    artist: 'Y. Mori',
    genres: 'Slice of Life, Fantasy, Drama',
    genreList: ['Slice of Life', 'Fantasy', 'Drama'],
    status: 'Completed',
    rating: 4.9,
    summary:
      'Tucked between a bookbinder and a cedar alley in Kyoto stands a tea house that appears only to travelers carrying an unsent letter. Proprietor Satsuki brews roasted hojicha while listening to stories that were never quite finished.',
    popularRank: 2,
    latestRank: 3,
    demoChapters: [
      {
        name: 'Chapter 1: Steam and Cedar',
        path: 'paper-crane-tea-house/ch-1',
        chapterNumber: 1,
        releaseTime: '2026-08-14',
        html: `
          <p>The kettle always sang a half-tone lower in autumn. Satsuki swept the damp maple leaves from the flagstones, folded a single square of mulberry paper into a crane, and set it beside the noren curtain.</p>
          <p>Her first guest of the evening wore a trench coat damp at the cuffs and held an envelope whose stamp had gone out of print twelve years ago. He hesitated on the threshold, surprised to find warm lamplight where only a brick wall had stood the previous Tuesday.</p>
          <p>"Come in before the rain follows you," Satsuki said gently, reaching for the earthenware teapot. "Roasted green tea takes three minutes. That is usually enough time to remember where a letter ought to begin."</p>
        `,
      },
      {
        name: 'Chapter 2: The Bookbinder Next Door',
        path: 'paper-crane-tea-house/ch-2',
        chapterNumber: 2,
        releaseTime: '2026-08-21',
        html: `
          <p>Every Thursday afternoon, old Mr. Fujimoto brought over offcuts of linen thread and marbled endpapers. In exchange, Satsuki poured him a tall mug of genmaicha and listened while he grumbled about modern glue bindings.</p>
          <p>"A book should open flat on a knee," he insisted, tapping the counter. "If the spine fights the reader, the reader forgets the story."</p>
          <p>That afternoon, a folded paper crane fluttered down from the lintel and landed squarely on his palm, carrying three words written in pale blue ink that made the old bookbinder smile for the first time all winter.</p>
        `,
      },
      {
        name: 'Chapter 3: The Last Train Home',
        path: 'paper-crane-tea-house/ch-3',
        chapterNumber: 3,
        releaseTime: '2026-08-28',
        html: `
          <p>When the cedar alley emptied and the distant chime of the commuter rail echoed across the river, Satsuki rinsed the last ceramic cup and dried it with a bleached cotton cloth.</p>
          <p>On the windowsill stood seven folded cranes, each holding a promise that had finally found its recipient. Outside, the first frost dusted the roof tiles in silver, and the kettle settled into a quiet hum until spring.</p>
        `,
      },
    ],
  },
  {
    path: 'orbital-cartographer',
    name: 'Memoirs of an Orbital Cartographer',
    cover: makeCoverSvg(
      'Memoirs of an Orbital Cartographer',
      'E. Vance',
      '#312e81',
      '#1e1b4b',
      '#c4b5fd'
    ),
    author: 'Elena Vance',
    artist: 'Studio Kestrel',
    genres: 'Sci-Fi, Adventure, Mystery',
    genreList: ['Sci-Fi', 'Adventure', 'Mystery'],
    status: 'Ongoing',
    rating: 4.6,
    summary:
      'Assigned to survey decommissioned relay beacons along the Jovian trojan belt, solitary navigator Tomas discovers an uncharted habitat broadcasting century-old classical piano recordings in perfect Morse intervals.',
    popularRank: 3,
    latestRank: 1,
    demoChapters: [
      {
        name: 'Chapter 1: Beacon 44-South',
        path: 'orbital-cartographer/ch-1',
        chapterNumber: 1,
        releaseTime: '2026-11-12',
        html: `
          <p>Space was rarely silent inside a survey skiff. There was the steady purr of the carbon-dioxide scrubbers, the soft click of the gyroscopes trimming attitude, and the low static hiss of the wideband receiver scanning for dead transponders.</p>
          <p>Tomas sipped lukewarm coffee from a baffled bulb and watched Beacon 44-South drift across the optical feed: a silver dodecahedron tumbling once every nineteen seconds. Except its antenna dish was not tumbling. It was tracking his hull.</p>
          <p>Then the speakers cleared, and a Chopin nocturne filled the cockpit, each pause clipped into crisp dots and dashes spelling out a set of orbital coordinates two hundred kilometers deeper into the dust cloud.</p>
        `,
      },
      {
        name: 'Chapter 2: Dust Ring Sonata',
        path: 'orbital-cartographer/ch-2',
        chapterNumber: 2,
        releaseTime: '2026-11-19',
        html: `
          <p>Plotting a burn through a trojan dust pocket meant trusting lidar echoes over star charts. Tomas nudged the reaction thrusters in half-second pulses, watching silver grit sparkle across the forward viewport like snow in headlights.</p>
          <p>Emerging from the veil, the habitat looked less like a station and more like a brass greenhouse spun around a hollow asteroid. Its docking ring flashed a welcoming amber strobe, and the radio shifted to a human voice: calm, unhurried, and unmistakably amused.</p>
          <p>"Welcome to Conservatory Nine, Navigator. Wipe your boots before entering the atrium; the ferns hate static."</p>
        `,
      },
    ],
  },
  {
    path: 'ashen-librarian',
    name: 'The Ashen Librarian of Solis',
    cover: makeCoverSvg(
      'The Ashen Librarian of Solis',
      'R. Halvorsen',
      '#7c2d12',
      '#431407',
      '#fdba74'
    ),
    author: 'R. Halvorsen',
    artist: 'N. Lind',
    genres: 'Fantasy, Action, Adventure',
    genreList: ['Fantasy', 'Action', 'Adventure'],
    status: 'Hiatus',
    rating: 4.5,
    summary:
      'In a desert empire where every spoken spell burns a page of the caster’s own memory, a quiet archivist restores forbidden folios from cinders, one borrowed recollection at a time.',
    popularRank: 4,
    latestRank: 4,
    demoChapters: [
      {
        name: 'Chapter 1: Cinders on Vellum',
        path: 'ashen-librarian/ch-1',
        chapterNumber: 1,
        releaseTime: '2026-06-05',
        html: `
          <p>The vault beneath Solis kept its books in sandstone alcoves so the desert heat would not curl the bindings. Lyra wore linen gloves dusted with chalk; even a stray drop of ink could wake an unsealed glyph.</p>
          <p>When the courier dropped a charred ledger onto her desk, ash drifted across the mosaic floor like dark snow. Yet when Lyra breathed across the blackened margins, pale gold lettering flared back to life, spelling the name of a city no living magistrate remembered.</p>
        `,
      },
      {
        name: 'Chapter 2: Salt Roads',
        path: 'ashen-librarian/ch-2',
        chapterNumber: 2,
        releaseTime: '2026-06-18',
        html: `
          <p>Before dawn, caravans crossed the salt flats by starlight to spare the pack beasts the midday glare. Lyra rode at the rear with two iron-bound scroll cases strapped to her saddle, listening to the rhythmic crunch of hooves over crusted brine.</p>
          <p>On the horizon, the ruins of the forgotten archive shimmered like glass: tall arches rising from a dry seabed where no map showed even a well.</p>
        `,
      },
    ],
  },
];

export const DEMO_PLUGIN_ID = 'demo';

export const DEMO_PLUGIN_META = {
  id: DEMO_PLUGIN_ID,
  name: 'Lumen Demo Library (Offline)',
  site: 'https://demo.lumen.local/',
  lang: 'English',
  version: '1.0.0',
  url: 'builtin://demo',
  iconUrl: makeCoverSvg('L D', 'Demo', '#312e81', '#1e1b4b', '#a5b4fc'),
};

export const DEMO_PLUGIN_FILTERS: PluginFilters = {
  genre: {
    label: 'Genre',
    type: 'ExcludableCheckboxGroup',
    value: { include: [], exclude: [] },
    options: [
      { label: 'Fantasy', value: 'Fantasy' },
      { label: 'Mystery', value: 'Mystery' },
      { label: 'Slice of Life', value: 'Slice of Life' },
      { label: 'Sci-Fi', value: 'Sci-Fi' },
      { label: 'Steampunk', value: 'Steampunk' },
      { label: 'Adventure', value: 'Adventure' },
      { label: 'Action', value: 'Action' },
    ],
  },
  status: {
    label: 'Status',
    type: 'Picker',
    value: 'All',
    options: [
      { label: 'All', value: 'All' },
      { label: 'Ongoing', value: 'Ongoing' },
      { label: 'Completed', value: 'Completed' },
      { label: 'Hiatus', value: 'Hiatus' },
    ],
  },
  completedOnly: {
    label: 'Completed only',
    type: 'Switch',
    value: false,
  },
  authorFilter: {
    label: 'Author contains',
    type: 'TextInput',
    value: '',
  },
};

export const DEMO_PLUGIN_SETTINGS: Record<string, PluginSettingDef> = {
  includeIllustratorNotes: {
    label: 'Include plate captions in chapters',
    type: 'Switch',
    value: true,
  },
  catalogSort: {
    label: 'Default demo ordering',
    type: 'Picker',
    value: 'popular',
    options: [
      { label: 'Popular', value: 'popular' },
      { label: 'Alphabetical', value: 'alpha' },
    ],
  },
};

export const demoPlugin = {
  id: DEMO_PLUGIN_ID,
  name: DEMO_PLUGIN_META.name,
  site: DEMO_PLUGIN_META.site,
  version: DEMO_PLUGIN_META.version,
  icon: DEMO_PLUGIN_META.iconUrl,
  filters: DEMO_PLUGIN_FILTERS,
  pluginSettings: DEMO_PLUGIN_SETTINGS,
  imageRequestInit: {},
  webStorageUtilized: false,

  resolveUrl(path: string, _isNovel?: boolean): string {
    return `${DEMO_PLUGIN_META.site}${path.replace(/^\/+/, '')}`;
  },

  async popularNovels(
    pageNo: number,
    options?: { showLatestNovels?: boolean; filters?: PluginFilters }
  ): Promise<NovelItem[]> {
    if (pageNo > 1) return [];
    let list = [...DEMO_NOVELS];

    const filters = options?.filters;
    if (filters) {
      const statusVal = filters.status?.value;
      if (typeof statusVal === 'string' && statusVal && statusVal !== 'All') {
        list = list.filter((n) => n.status === statusVal);
      }
      if (filters.completedOnly?.value === true) {
        list = list.filter((n) => n.status === 'Completed');
      }
      const authorVal = filters.authorFilter?.value;
      if (typeof authorVal === 'string' && authorVal.trim()) {
        const q = authorVal.trim().toLowerCase();
        list = list.filter((n) => (n.author || '').toLowerCase().includes(q));
      }
      const genreVal = filters.genre?.value;
      if (genreVal && typeof genreVal === 'object' && !Array.isArray(genreVal)) {
        const inc = genreVal.include ?? [];
        const exc = genreVal.exclude ?? [];
        if (inc.length > 0) {
          list = list.filter((n) => inc.every((g) => n.genreList.includes(g)));
        }
        if (exc.length > 0) {
          list = list.filter((n) => exc.every((g) => !n.genreList.includes(g)));
        }
      }
    }

    if (options?.showLatestNovels) {
      list.sort((a, b) => a.latestRank - b.latestRank);
    } else {
      list.sort((a, b) => a.popularRank - b.popularRank);
    }

    return list.map((n) => ({ name: n.name, path: n.path, cover: n.cover }));
  },

  async searchNovels(term: string, pageNo: number): Promise<NovelItem[]> {
    if (pageNo > 1) return [];
    const q = term.trim().toLowerCase();
    if (!q) return this.popularNovels(1);
    return DEMO_NOVELS.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        (n.author || '').toLowerCase().includes(q) ||
        n.genreList.some((g) => g.toLowerCase().includes(q)) ||
        (n.summary || '').toLowerCase().includes(q)
    ).map((n) => ({ name: n.name, path: n.path, cover: n.cover }));
  },

  async parseNovel(novelPath: string): Promise<SourceNovel> {
    const clean = novelPath.replace(/^\/+/, '');
    const found = DEMO_NOVELS.find((n) => n.path === clean) ?? DEMO_NOVELS[0];
    return {
      path: found.path,
      name: found.name,
      cover: found.cover,
      author: found.author,
      artist: found.artist,
      genres: found.genres,
      summary: found.summary,
      status: found.status,
      rating: found.rating,
      chapters: found.demoChapters.map((c) => ({
        name: c.name,
        path: c.path,
        chapterNumber: c.chapterNumber,
        releaseTime: c.releaseTime,
      })),
    };
  },

  async parseChapter(chapterPath: string): Promise<string> {
    const clean = chapterPath.replace(/^\/+/, '');
    for (const novel of DEMO_NOVELS) {
      const ch = novel.demoChapters.find((c) => c.path === clean);
      if (ch) return ch.html;
    }
    throw new Error(`Demo chapter not found: ${chapterPath}`);
  },
};
