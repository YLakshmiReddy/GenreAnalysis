/* ================================================================
   CineScope Multi-OTT — Frontend Logic
   ================================================================ */

const API = 'http://localhost:5000/api';

Chart.defaults.color = '#a0a0b8';
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.plugins.tooltip.backgroundColor = '#1a1a28';
Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,0.1)';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 12;
Chart.defaults.plugins.tooltip.titleFont = { weight: '700', size: 13 };

const PALETTE = [
  '#8b5cf6','#e50914','#3b82f6','#f59e0b','#14b8a6',
  '#ec4899','#22c55e','#f97316','#06b6d4','#a855f7',
  '#ef4444','#10b981','#6366f1','#84cc16','#0ea5e9',
  '#d946ef','#fb923c','#34d399','#60a5fa','#fbbf24'
];

const charts  = {};
let currentPlatform = 'All';
let platformData    = [];   // cached from /api/platforms
let trendData       = null;
let trendView       = 'both';
let compareMode     = 'pct';

// ── Rating descriptions ───────────────────────────────────────────────────────
const RATING_INFO = {
  // Legacy certifications
  'TV-MA':    { full: 'Mature Audiences',          age: '17+',  desc: 'For adults only.', color: '#ef4444' },
  'TV-14':    { full: 'Parents Strongly Cautioned', age: '14+',  desc: 'May be unsuitable for children under 14.', color: '#f97316' },
  'TV-PG':    { full: 'Parental Guidance',          age: '7+',   desc: 'Some material may not suit young children.', color: '#f59e0b' },
  'TV-G':     { full: 'General Audience',           age: 'All',  desc: 'Suitable for all ages.', color: '#22c55e' },
  'TV-Y':     { full: 'All Children',               age: 'All',  desc: 'Appropriate for all children.', color: '#84cc16' },
  'TV-Y7':    { full: 'Older Children',             age: '7+',   desc: 'Directed to children 7 and above.', color: '#14b8a6' },
  'TV-Y7-FV': { full: 'Older Children (Fantasy)',   age: '7+',   desc: 'Same as TV-Y7, more intense fantasy.', color: '#0ea5e9' },
  'R':        { full: 'Restricted',                 age: '17+',  desc: 'Under 17 requires parent.', color: '#e50914' },
  'PG-13':    { full: 'Parental Guidance',          age: '13+',  desc: 'Moderate content, 13+.', color: '#a855f7' },
  'PG':       { full: 'Parental Guidance',          age: 'Any',  desc: 'Parents encouraged to supervise.', color: '#8b5cf6' },
  'G':        { full: 'General Audiences',          age: 'All',  desc: 'All ages admitted.', color: '#06b6d4' },
  'NR':       { full: 'Not Rated',                  age: '—',    desc: 'Not submitted for rating.', color: '#6b7280' },

  // Score rating categories
  'Exceptional (8.0+)':  { full: 'Exceptional (8.0+)',  age: 'Highly Rated', desc: 'Acclaimed masterpieces with excellent reviews.', color: '#22c55e' },
  'Very Good (7.0-7.9)': { full: 'Very Good (7.0-7.9)', age: 'Recommended',  desc: 'Highly enjoyable, well-received titles.', color: '#84cc16' },
  'Average (6.0-6.9)':   { full: 'Average (6.0-6.9)',   age: 'Decent',       desc: 'Mainstream content with average reviews.', color: '#f59e0b' },
  'Mediocre (5.0-5.9)':  { full: 'Mediocre (5.0-5.9)',  age: 'Flawed',       desc: 'Titles with mixed reviews or mediocre ratings.', color: '#f97316' },
  'Poor (<5.0)':         { full: 'Poor (<5.0)',         age: 'Low Rated',    desc: 'Titles with low ratings and poor reviews.', color: '#ef4444' },
  'Unrated':             { full: 'Unrated / No Votes',  age: 'Unknown',      desc: 'Titles without enough ratings on TMDB yet.', color: '#6b7280' },
};

// ── Language readable names ──────────────────────────────────────────────────
const LANG_NAMES = {
  en:'English', hi:'Hindi', ta:'Tamil', te:'Telugu', ml:'Malayalam',
  kn:'Kannada', mr:'Marathi', bn:'Bengali', ja:'Japanese', ko:'Korean',
  fr:'French', es:'Spanish', de:'German', it:'Italian', pt:'Portuguese',
  zh:'Chinese', ar:'Arabic', tr:'Turkish', ru:'Russian', th:'Thai',
};

// ── Utilities ─────────────────────────────────────────────────────────────────
function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }

function animateCounter(el, target) {
  const start = performance.now(), dur = 1200;
  const update = now => {
    const p = Math.min((now - start) / dur, 1);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.floor(e * target).toLocaleString();
    if (p < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

function initParticles() {
  const c = document.getElementById('particles');
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.cssText = `left:${Math.random()*100}%;width:${1+Math.random()*2}px;height:${1+Math.random()*2}px;animation-duration:${8+Math.random()*16}s;animation-delay:${Math.random()*12}s;background:${Math.random()>.5?'rgba(139,92,246,0.7)':'rgba(229,9,20,0.5)'};`;
    c.appendChild(p);
  }
}

window.addEventListener('scroll', () =>
  document.getElementById('navbar').classList.toggle('scrolled', scrollY > 40));

// ── Section navigation ────────────────────────────────────────────────────────
function showSection(name, linkEl) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(a => a.classList.remove('active'));
  document.getElementById(`section-${name}`).classList.add('active');
  if (linkEl) linkEl.classList.add('active');
  window.scrollTo({ top: document.querySelector('.hero').offsetHeight - 64, behavior: 'smooth' });
  if (name === 'compare')   loadCompareSection();
  if (name === 'genres')    loadGenreGrid();
  if (name === 'trends')    loadTrends();
  if (name === 'recommend') initRecommendSection();
}

// ── Global platform change ────────────────────────────────────────────────────
function setPlatform(platform, btn) {
  currentPlatform = platform;
  document.querySelectorAll('.platform-pill').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  // Refresh all currently visible charts
  loadStats();
  loadTopGenres('All');
  loadRatingDonut();
  loadLanguageChart();
  loadReleaseYearChart();
}

// ── Meta / header badges ──────────────────────────────────────────────────────
async function loadMeta() {
  try {
    const d = await (await fetch(`${API}/meta`)).json();
    document.getElementById('dataSource').textContent = d.source || 'Live Data';
    if (d.last_fetch && d.last_fetch !== 'N/A')
      document.getElementById('lastFetch').textContent = `Updated: ${d.last_fetch}`;
  } catch {}
}

// ── Stats ─────────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const d = await (await fetch(`${API}/stats?platform=${encodeURIComponent(currentPlatform)}`)).json();
    animateCounter(document.getElementById('stat-total'),     d.total);
    animateCounter(document.getElementById('stat-movies'),    d.movies);
    animateCounter(document.getElementById('stat-shows'),     d.tv_shows);
    animateCounter(document.getElementById('stat-platforms'), d.platforms);
    animateCounter(document.getElementById('stat-genres'),    d.genres);
    document.querySelectorAll('.stat-card').forEach(c =>
      setTimeout(() => c.classList.add('visible'), parseInt(c.dataset.delay || 0)));
  } catch (e) { console.error(e); }
}

// ── Platform strip + cards ────────────────────────────────────────────────────
async function loadPlatforms() {
  try {
    platformData = await (await fetch(`${API}/platforms`)).json();

    // Hero strip
    const strip = document.getElementById('platformStrip');
    strip.innerHTML = platformData.map(p =>
      `<div class="platform-dot" style="background:${p.color}" title="${p.platform}: ${p.count.toLocaleString()} titles">
         <span>${p.platform.split(' ')[0]}</span>
       </div>`).join('');

    // Global filter pills
    const pills = document.getElementById('platformPills');
    pills.innerHTML = `<button class="platform-pill active" onclick="setPlatform('All',this)">All</button>` +
      platformData.map(p =>
        `<button class="platform-pill" style="--pc:${p.color}" onclick="setPlatform('${p.platform}',this)">${p.platform}</button>`
      ).join('');

    // Overview platform cards
    const cards = document.getElementById('platformCards');
    cards.innerHTML = platformData.map(p =>
      `<div class="platform-stat-card" style="--pc:${p.color}" onclick="setPlatform('${p.platform}', document.querySelector('.platform-pill[onclick*=\\'${p.platform}\\']'))">
         <div class="psc-name">${p.platform}</div>
         <div class="psc-count">${p.count.toLocaleString()}</div>
         <div class="psc-label">titles</div>
       </div>`
    ).join('');

    // Recommend platform dropdown
    const sel = document.getElementById('recPlatform');
    platformData.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.platform; opt.textContent = p.platform;
      sel.appendChild(opt);
    });

    // Top rated pills
    const trp = document.getElementById('topRatedPlatformPills');
    trp.innerHTML = `<button class="pill active" onclick="loadTopRated('All',this)">All</button>` +
      platformData.slice(0,6).map(p =>
        `<button class="pill" onclick="loadTopRated('${p.platform}',this)">${p.platform.split(' ')[0]}</button>`
      ).join('');

  } catch (e) { console.error(e); }
}

// ── Genre Bar chart ──────────────────────────────────────────────────────────
async function loadTopGenres(type = 'All', btn) {
  if (btn) { btn.closest('.filter-pills').querySelectorAll('.pill').forEach(p => p.classList.remove('active')); btn.classList.add('active'); }
  try {
    const d = await (await fetch(`${API}/genres?platform=${encodeURIComponent(currentPlatform)}&type=${type}&top=15`)).json();
    destroyChart('genreBar');
    charts['genreBar'] = new Chart(document.getElementById('genreBarChart').getContext('2d'), {
      type: 'bar',
      data: {
        labels: d.map(x => x.genre),
        datasets: [{ label: 'Titles', data: d.map(x => x.count),
          backgroundColor: d.map((_,i) => PALETTE[i%PALETTE.length]+'cc'),
          borderColor: d.map((_,i) => PALETTE[i%PALETTE.length]),
          borderWidth: 1, borderRadius: 6 }]
      },
      options: { responsive:true, maintainAspectRatio:false, indexAxis:'y',
        plugins:{ legend:{display:false} },
        scales:{ x:{grid:{color:'rgba(255,255,255,0.04)'}}, y:{grid:{display:false}, ticks:{font:{size:11}}} } }
    });
  } catch (e) { console.error(e); }
}

// ── Rating Donut ─────────────────────────────────────────────────────────────
async function loadRatingDonut() {
  try {
    const d = await (await fetch(`${API}/ratings?platform=${encodeURIComponent(currentPlatform)}`)).json();
    if (!d.length) return;
    const total = d.reduce((s, x) => s + x.count, 0);
    const bgColors  = d.map((x,i) => (RATING_INFO[x.rating]?.color || PALETTE[i%PALETTE.length])+'cc');
    const brdColors = d.map((x,i) =>  RATING_INFO[x.rating]?.color || PALETTE[i%PALETTE.length]);
    const labels    = d.map(x => {
      const info = RATING_INFO[x.rating];
      return info ? (info.full === x.rating ? x.rating : `${x.rating} — ${info.full}`) : x.rating;
    });
    destroyChart('ratingDonut');
    charts['ratingDonut'] = new Chart(document.getElementById('ratingDonutChart').getContext('2d'), {
      type: 'doughnut',
      data: { labels, datasets:[{ data: d.map(x=>x.count), backgroundColor: bgColors, borderColor: brdColors, borderWidth:2, hoverOffset:10 }] },
      options: { responsive:true, maintainAspectRatio:false, cutout:'62%',
        plugins:{
          legend:{ position:'bottom', labels:{ padding:10, font:{size:10}, boxWidth:12 } },
          tooltip:{ callbacks:{
            title: items => { const info = RATING_INFO[d[items[0].dataIndex].rating]; return info ? `${d[items[0].dataIndex].rating} · ${info.age}` : d[items[0].dataIndex].rating; },
            label: item  => { const pct = ((item.raw/total)*100).toFixed(1); const info = RATING_INFO[d[item.dataIndex].rating]; return [`  ${item.raw.toLocaleString()} titles (${pct}%)`, info ? `  ${info.desc}` : ''].filter(Boolean); }
          }}
        } }
    });
    renderRatingGuide(d);
  } catch (e) { console.error(e); }
}

function renderRatingGuide(data) {
  const ex = document.getElementById('ratingGuideCard'); if (ex) ex.remove();
  const present = data.map(d => d.rating);
  const el = document.createElement('div');
  el.id = 'ratingGuideCard'; el.className = 'rating-guide-card';
  el.innerHTML = `<div class="rating-guide-header"><span class="rating-guide-icon">📋</span><div><h4 class="rating-guide-title">What Do These Ratings Mean?</h4><p class="rating-guide-subtitle">Rating metrics used to classify library content</p></div></div>
  <div class="rating-guide-grid">${present.map(code => { const info = RATING_INFO[code]; if (!info) return ''; return `<div class="rating-guide-item"><div class="rg-badge" style="background:${info.color}22;border-color:${info.color}55;color:${info.color}">${code.split(' (')[0]}</div><div class="rg-info"><div class="rg-name">${info.full} <span class="rg-age">${info.age}</span></div><div class="rg-desc">${info.desc}</div></div></div>`; }).join('')}</div>`;
  const donutCard = document.getElementById('ratingDonutChart').closest('.chart-card');
  donutCard.insertAdjacentElement('afterend', el);
}

// ── Language chart ────────────────────────────────────────────────────────────
async function loadLanguageChart() {
  try {
    const d = await (await fetch(`${API}/languages?platform=${encodeURIComponent(currentPlatform)}`)).json();
    if (!d.length) return;
    destroyChart('language');
    charts['language'] = new Chart(document.getElementById('languageChart').getContext('2d'), {
      type: 'bar',
      data: {
        labels: d.map(x => x.language),
        datasets:[{ label:'Titles', data: d.map(x=>x.count),
          backgroundColor: d.map((_,i) => PALETTE[i%PALETTE.length]+'bb'),
          borderColor:     d.map((_,i) => PALETTE[i%PALETTE.length]),
          borderWidth:1, borderRadius:5 }]
      },
      options:{ responsive:true, maintainAspectRatio:false,
        plugins:{legend:{display:false}, tooltip:{callbacks:{
          title: items => `${items[0].label} (${d[items[0].dataIndex].lang_code})`,
          label: item  => `  ${item.raw.toLocaleString()} titles`
        }}},
        scales:{ x:{grid:{display:false}}, y:{grid:{color:'rgba(255,255,255,0.04)'}} } }
    });
  } catch (e) { console.error(e); }
}

// ── Release Year ──────────────────────────────────────────────────────────────
async function loadReleaseYearChart() {
  try {
    const d = await (await fetch(`${API}/release_years?platform=${encodeURIComponent(currentPlatform)}`)).json();
    destroyChart('releaseYear');
    charts['releaseYear'] = new Chart(document.getElementById('releaseYearChart').getContext('2d'), {
      type:'line',
      data:{ labels: d.map(x=>x.year),
        datasets:[{ label:'Titles', data: d.map(x=>x.count),
          borderColor:'#f59e0b', backgroundColor:'rgba(245,158,11,0.12)',
          fill:true, tension:0.4, pointRadius:3, pointBackgroundColor:'#f59e0b' }] },
      options:{ responsive:true, maintainAspectRatio:false,
        plugins:{legend:{display:false}},
        scales:{ x:{grid:{color:'rgba(255,255,255,0.04)'}, ticks:{maxTicksLimit:8}}, y:{grid:{color:'rgba(255,255,255,0.04)'}} } }
    });
  } catch (e) { console.error(e); }
}

// ═══════════════════════════ PLATFORM WARS ══════════════════════════════════

let compareData = null;

function setPlatformCompareMode(mode, btn) {
  compareMode = mode;
  btn.closest('.filter-pills').querySelectorAll('.pill').forEach(p=>p.classList.remove('active'));
  btn.classList.add('active');
  if (compareData) renderPlatformCompareChart();
}

async function loadCompareSection() {
  if (!compareData) {
    try {
      compareData = await (await fetch(`${API}/platform_compare?top=8`)).json();
    } catch (e) { console.error(e); return; }
  }
  renderPlatformCompareChart();
  loadPlatformSizeChart();
  loadPlatformTypeMix();
  loadTopRated('All');
}

function renderPlatformCompareChart() {
  destroyChart('platformCompare');
  const genres    = compareData.genres;
  const platforms = compareData.platforms;
  const datasets  = Object.entries(platforms).map(([name, info]) => ({
    label: name,
    data:  compareMode === 'pct' ? info.pct : info.counts,
    backgroundColor: info.color + 'aa',
    borderColor:     info.color,
    borderWidth: 1, borderRadius: 4,
  }));
  charts['platformCompare'] = new Chart(document.getElementById('platformCompareChart').getContext('2d'), {
    type: 'bar',
    data: { labels: genres, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins:{ legend:{ position:'bottom', labels:{padding:10, font:{size:10}, boxWidth:12} } },
      scales:{
        x:{ grid:{color:'rgba(255,255,255,0.04)'} },
        y:{ grid:{color:'rgba(255,255,255,0.04)'},
            ticks:{ callback: v => compareMode==='pct' ? v+'%' : v } }
      }
    }
  });
}

async function loadPlatformSizeChart() {
  try {
    destroyChart('platformSize');
    const d = platformData.length ? platformData : await (await fetch(`${API}/platforms`)).json();
    charts['platformSize'] = new Chart(document.getElementById('platformSizeChart').getContext('2d'), {
      type: 'bar',
      data:{ labels: d.map(x=>x.platform),
        datasets:[{ label:'Titles', data: d.map(x=>x.count),
          backgroundColor: d.map(x=>x.color+'cc'),
          borderColor: d.map(x=>x.color), borderWidth:1, borderRadius:6 }] },
      options:{ responsive:true, maintainAspectRatio:false, indexAxis:'y',
        plugins:{legend:{display:false}},
        scales:{ x:{grid:{color:'rgba(255,255,255,0.04)'}}, y:{grid:{display:false}} } }
    });
  } catch (e) { console.error(e); }
}

async function loadPlatformTypeMix() {
  try {
    const d = platformData.length ? platformData : await (await fetch(`${API}/platforms`)).json();
    const platforms = d.map(p => p.platform);
    const movieCounts = [], tvCounts = [];
    await Promise.all(platforms.map(async p => {
      const s = await (await fetch(`${API}/stats?platform=${encodeURIComponent(p)}`)).json();
      movieCounts.push(s.movies || 0);
      tvCounts.push(s.tv_shows || 0);
    }));
    destroyChart('platformTypeMix');
    charts['platformTypeMix'] = new Chart(document.getElementById('platformTypeMixChart').getContext('2d'), {
      type:'bar',
      data:{ labels: platforms,
        datasets:[
          { label:'Movies',  data: movieCounts, backgroundColor:'rgba(229,9,20,0.7)',   borderColor:'#e50914', borderWidth:1, borderRadius:4, stack:'s' },
          { label:'TV Shows',data: tvCounts,    backgroundColor:'rgba(59,130,246,0.7)', borderColor:'#3b82f6', borderWidth:1, borderRadius:4, stack:'s' }
        ] },
      options:{ responsive:true, maintainAspectRatio:false,
        plugins:{ legend:{position:'bottom', labels:{padding:10, font:{size:10}}} },
        scales:{ x:{stacked:true, grid:{display:false}, ticks:{font:{size:9}}}, y:{stacked:true, grid:{color:'rgba(255,255,255,0.04)'}} } }
    });
  } catch (e) { console.error(e); }
}

async function loadTopRated(platform = 'All', btn) {
  if (btn) { btn.closest('.filter-pills').querySelectorAll('.pill').forEach(p=>p.classList.remove('active')); btn.classList.add('active'); }
  try {
    const d = await (await fetch(`${API}/top_rated?platform=${encodeURIComponent(platform)}&limit=6`)).json();
    const grid = document.getElementById('topRatedGrid');
    if (!d.length) { grid.innerHTML = '<p style="color:var(--text-muted);padding:20px">No rated titles found.</p>'; return; }
    grid.innerHTML = d.map(m => `
      <div class="top-rated-card">
        <div class="tr-score">${m.imdb_score ? m.imdb_score.toFixed(1) : '—'}</div>
        <div class="tr-info">
          <div class="tr-title">${m.title}</div>
          <div class="tr-meta">
            <span class="tr-platform" style="color:${platformData.find(p=>p.platform===m.platform)?.color||'#888'}">${m.platform}</span>
            · ${m.release_year || '—'} · ${m.type}
          </div>
          <div class="tr-genres">${(m.listed_in||'').split(',').slice(0,2).map(g=>`<span class="genre-tag">${g.trim()}</span>`).join('')}</div>
        </div>
      </div>`).join('');
  } catch (e) { console.error(e); }
}

// ═══════════════════════════ GENRE EXPLORER ═════════════════════════════════

async function loadGenreGrid() {
  try {
    const genres = await (await fetch(`${API}/all_genres`)).json();
    const grid = document.getElementById('genreGrid');
    grid.innerHTML = '';
    genres.slice(0, 50).forEach(g => {
      const chip = document.createElement('div');
      chip.className = 'genre-chip'; chip.textContent = g;
      chip.onclick = () => loadGenreDetail(g, chip);
      grid.appendChild(chip);
    });
  } catch (e) { console.error(e); }
}

async function loadGenreDetail(genre, chip) {
  document.querySelectorAll('.genre-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  try {
    const d = await (await fetch(`${API}/genre_detail?genre=${encodeURIComponent(genre)}&platform=${encodeURIComponent(currentPlatform)}`)).json();
    const panel = document.getElementById('genreDetailPanel');
    panel.style.display = 'block';
    document.getElementById('genreDetailTitle').textContent = genre;
    document.getElementById('genreMiniStats').innerHTML = `
      <div class="mini-stat">Total: <span>${d.total}</span></div>
      <div class="mini-stat">Movies: <span>${d.movies}</span></div>
      <div class="mini-stat">TV Shows: <span>${d.tv_shows}</span></div>`;

    destroyChart('genreTrend');
    charts['genreTrend'] = new Chart(document.getElementById('genreTrendChart').getContext('2d'), {
      type:'bar',
      data:{ labels: d.by_year.map(x=>x.year),
        datasets:[{ label:'Titles', data: d.by_year.map(x=>x.count),
          backgroundColor:'rgba(139,92,246,0.6)', borderColor:'#8b5cf6', borderWidth:1, borderRadius:4 }] },
      options:{ responsive:true, maintainAspectRatio:false,
        plugins:{legend:{display:false}},
        scales:{ x:{grid:{display:false}, ticks:{maxTicksLimit:8}}, y:{grid:{color:'rgba(255,255,255,0.04)'}} } }
    });

    // Platform breakdown chart
    destroyChart('genrePlatform');
    if (d.by_platform && d.by_platform.length) {
      charts['genrePlatform'] = new Chart(document.getElementById('genrePlatformChart').getContext('2d'), {
        type:'bar',
        data:{ labels: d.by_platform.map(x=>x.platform),
          datasets:[{ label:'Titles', data: d.by_platform.map(x=>x.count),
            backgroundColor: d.by_platform.map(x=>x.color+'bb'),
            borderColor: d.by_platform.map(x=>x.color), borderWidth:1, borderRadius:5 }] },
        options:{ responsive:true, maintainAspectRatio:false, indexAxis:'y',
          plugins:{legend:{display:false}},
          scales:{ x:{grid:{color:'rgba(255,255,255,0.04)'}}, y:{grid:{display:false}} } }
      });
    }
    panel.scrollIntoView({ behavior:'smooth', block:'nearest' });
  } catch (e) { console.error(e); showToast('Could not load genre details.'); }
}

// ═══════════════════════════ TRENDS ═════════════════════════════════════════

async function loadTrends() {
  if (trendData) {
    renderTrendChart();
    loadPlatformTrends();
    return;
  }
  try {
    trendData = await (await fetch(`${API}/trend?platform=${encodeURIComponent(currentPlatform)}`)).json();
    renderTrendChart();
    loadPlatformTrends();
  } catch (e) { console.error(e); }
}

function setTrendView(view, btn) {
  trendView = view;
  btn.closest('.filter-pills').querySelectorAll('.pill').forEach(p=>p.classList.remove('active'));
  btn.classList.add('active');
  if (trendData) renderTrendChart();
}

function renderTrendChart() {
  destroyChart('trend');
  const datasets = [];
  if (trendView !== 'tv')    datasets.push({ label:'Movies',   data: trendData.map(d=>d['Movie']||0),    borderColor:'#e50914', backgroundColor:'rgba(229,9,20,0.12)',   fill:true, tension:0.4, pointRadius:4, pointBackgroundColor:'#e50914' });
  if (trendView !== 'movie') datasets.push({ label:'TV Shows', data: trendData.map(d=>d['TV Show']||0), borderColor:'#3b82f6', backgroundColor:'rgba(59,130,246,0.10)', fill:true, tension:0.4, pointRadius:4, pointBackgroundColor:'#3b82f6' });
  charts['trend'] = new Chart(document.getElementById('trendAreaChart').getContext('2d'), {
    type:'line',
    data:{ labels: trendData.map(d=>d.year), datasets },
    options:{ responsive:true, maintainAspectRatio:false,
      interaction:{mode:'index',intersect:false},
      plugins:{legend:{position:'top'}},
      scales:{ x:{grid:{color:'rgba(255,255,255,0.04)'}}, y:{grid:{color:'rgba(255,255,255,0.04)'}} } }
  });
}

async function loadPlatformTrends() {
  try {
    const data = await (await fetch(`${API}/platform_trend`)).json();
    destroyChart('platformTrend');
    const years = data.map(d => d.year);
    
    // Construct line datasets for each platform dynamically
    const datasets = platformData.map(p => {
      const platName = p.platform;
      return {
        label: platName,
        data: data.map(d => d[platName] || 0),
        borderColor: p.color,
        backgroundColor: p.color + '14',
        fill: false,
        tension: 0.35,
        pointRadius: 3,
        pointBackgroundColor: p.color
      };
    });

    charts['platformTrend'] = new Chart(document.getElementById('platformTrendChart').getContext('2d'), {
      type: 'line',
      data: { labels: years, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { padding: 10, font: { size: 9.5 }, boxWidth: 12 } } },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.04)' } },
          y: { grid: { color: 'rgba(255,255,255,0.04)' } }
        }
      }
    });
  } catch (e) { console.error(e); }
}

// ═══════════════════════════ RECOMMENDATIONS ════════════════════════════════

async function initRecommendSection() {
  if (document.getElementById('recGenre').options.length > 1) { loadRecommendations(); return; }
  try {
    const genres = await (await fetch(`${API}/all_genres`)).json();
    const sel = document.getElementById('recGenre');
    genres.forEach(g => { const o = document.createElement('option'); o.value=g; o.textContent=g; sel.appendChild(o); });
    loadRecommendations();
  } catch (e) { console.error(e); }
}

async function loadRecommendations() {
  const genre    = document.getElementById('recGenre').value;
  const platform = document.getElementById('recPlatform').value;
  const type     = document.getElementById('recType').value;
  const title    = document.getElementById('titleSearch').value.trim();
  const loading  = document.getElementById('recLoading');
  const grid     = document.getElementById('recGrid');

  loading.style.display = 'flex'; grid.innerHTML = '';
  const oldBanner = document.getElementById('coldStartBanner'); if (oldBanner) oldBanner.remove();
  const oldLabel  = document.querySelector('.results-label');   if (oldLabel)  oldLabel.remove();

  try {
    const params = new URLSearchParams({ genre, platform, type, title, limit: 12 });
    const data   = await (await fetch(`${API}/recommend?${params}`)).json();
    loading.style.display = 'none';

    if (data.status === 'not_found') {
      const banner = document.createElement('div');
      banner.id = 'coldStartBanner'; banner.className = 'cold-start-banner';
      const suggHTML = data.suggestions.length
        ? `<div class="suggestion-label">Did you mean…?</div><div class="suggestion-chips">${data.suggestions.map(s=>`<button class="suggestion-chip" onclick="selectSuggestion('${s.replace(/'/g,"\\'")}')">${s}</button>`).join('')}</div>`
        : `<p class="no-suggestion-text">No similar titles found in our dataset.</p>`;
      banner.innerHTML = `<div class="cold-start-icon">🔍</div><div class="cold-start-body"><h3 class="cold-start-title">"${data.search_title}" is not in our dataset</h3><p class="cold-start-reason">This title may be very new or not available on tracked platforms. This is the <strong>Cold Start Problem</strong> in recommendation systems.</p>${suggHTML}<div class="cold-start-actions"><button class="btn-ghost sm" onclick="clearSearch()">Clear & Browse All</button></div></div>`;
      grid.parentElement.insertBefore(banner, grid);
      return;
    }

    const movies = data.results || [];
    if (data.status === 'found') {
      const label = document.createElement('div'); label.className = 'results-label';
      label.innerHTML = `<span class="results-label-icon">✓</span> Showing titles similar to <strong>"${data.search_title}"</strong>`;
      grid.parentElement.insertBefore(label, grid);
    }

    if (!movies.length) { grid.innerHTML = `<div class="empty-state"><div class="emoji">🎭</div><p>No results match your filters.</p></div>`; return; }

    movies.forEach((m, i) => {
      const card = document.createElement('div');
      card.className = 'movie-card'; card.style.animationDelay = `${i*0.05}s`;
      const typeClass = m.type === 'Movie' ? 'movie' : 'tv';
      const pColor    = platformData.find(p => p.platform === m.platform)?.color || '#888';
      const genres    = (m.listed_in||'').split(',').slice(0,3);
      const score     = m.imdb_score && m.imdb_score !== 'Unknown' ? `⭐ ${parseFloat(m.imdb_score).toFixed(1)}` : '';
      card.innerHTML = `
        <div class="movie-card-header">
          <span class="movie-type-badge ${typeClass}">${m.type}</span>
          <span class="movie-platform-badge" style="border-color:${pColor};color:${pColor}">${m.platform||'—'}</span>
        </div>
        <div class="movie-title">${m.title}</div>
        <div class="movie-genres">${genres.map(g=>`<span class="genre-tag">${g.trim()}</span>`).join('')}</div>
        <p class="movie-desc">${m.description||m.overview||''}</p>
        <div class="movie-footer">
          <span>📅 ${m.release_year||'—'}</span>
          ${score ? `<span>${score}</span>` : ''}
        </div>`;
      card.onclick = () => openModal(m);
      grid.appendChild(card);
    });
  } catch (e) { loading.style.display='none'; console.error(e); showToast('Failed to load recommendations.'); }
}

function selectSuggestion(title) { document.getElementById('titleSearch').value = title; loadRecommendations(); }
function clearSearch() {
  document.getElementById('titleSearch').value = '';
  const b = document.getElementById('coldStartBanner'); if(b) b.remove();
  const l = document.querySelector('.results-label'); if(l) l.remove();
  loadRecommendations();
}

// ── Autocomplete ──────────────────────────────────────────────────────────────
let acTimer;
document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('titleSearch');
  const box   = document.getElementById('autocompleteBox');
  input.addEventListener('input', () => {
    clearTimeout(acTimer);
    const q = input.value.trim();
    if (q.length < 2) { box.classList.remove('open'); return; }
    acTimer = setTimeout(async () => {
      try {
        const titles = await (await fetch(`${API}/search?q=${encodeURIComponent(q)}`)).json();
        box.innerHTML = titles.map(t => `<div class="autocomplete-item" onclick="selectTitle('${t.replace(/'/g,"\\'")}')">${t}</div>`).join('');
        box.classList.toggle('open', titles.length > 0);
      } catch {}
    }, 220);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) box.classList.remove('open'); });
});
function selectTitle(title) { document.getElementById('titleSearch').value = title; document.getElementById('autocompleteBox').classList.remove('open'); }

// ── Modal ─────────────────────────────────────────────────────────────────────
function openModal(m) {
  const modal = document.getElementById('movieModal');
  const pColor = platformData.find(p => p.platform === m.platform)?.color || '#888';
  const typeBadge = document.getElementById('modalType');
  typeBadge.textContent = m.type;
  typeBadge.style.cssText = m.type === 'Movie'
    ? 'background:rgba(229,9,20,0.2);color:#fca5a5;border:1px solid rgba(229,9,20,0.3)'
    : 'background:rgba(59,130,246,0.2);color:#93c5fd;border:1px solid rgba(59,130,246,0.3)';
  const pBadge = document.getElementById('modalPlatform');
  pBadge.textContent = m.platform || '';
  pBadge.style.cssText = `background:${pColor}22;color:${pColor};border:1px solid ${pColor}55`;
  document.getElementById('modalTitle').textContent = m.title;
  document.getElementById('modalMeta').innerHTML = `
    <span>📅 ${m.release_year||'—'}</span>
    ${m.duration ? `<span>⏱ ${m.duration}</span>` : ''}
    ${m.language ? `<span>🗣 ${LANG_NAMES[m.language]||m.language.toUpperCase()}</span>` : ''}
    ${m.imdb_score && m.imdb_score !== 'Unknown' ? `<span>⭐ ${parseFloat(m.imdb_score).toFixed(1)}</span>` : ''}
    ${m.age_rating && m.age_rating !== 'Unknown' ? `<span>🔞 ${m.age_rating}</span>` : ''}`;
  document.getElementById('modalGenres').innerHTML = (m.listed_in||'').split(',').map(g=>`<span class="genre-tag">${g.trim()}</span>`).join('');
  document.getElementById('modalDesc').textContent = m.description || m.overview || 'No description available.';
  modal.classList.add('open');
}

function findSimilarFromModal() {
  document.getElementById('titleSearch').value = document.getElementById('modalTitle').textContent;
  document.getElementById('movieModal').classList.remove('open');
  showSection('recommend', document.querySelectorAll('.nav-link')[4]);
  loadRecommendations();
}
function closeModal(e) { if (e.target === document.getElementById('movieModal')) document.getElementById('movieModal').classList.remove('open'); }

// ── Init ──────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  initParticles();
  await loadMeta();
  await loadPlatforms();
  await loadStats();
  await loadTopGenres('All');
  await loadRatingDonut();
  await loadLanguageChart();
  await loadReleaseYearChart();
});
