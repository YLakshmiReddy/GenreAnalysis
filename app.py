"""
app.py  —  CineScope Multi-OTT Backend
Supports both the legacy netflix_titles.csv and the new ott_combined.csv
from TMDB. Auto-detects which data is available.
"""
import os, difflib, json
import pandas as pd
import numpy as np
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

app = Flask(__name__, static_folder='static')
CORS(app)

BASE_DIR    = os.path.dirname(os.path.abspath(__file__))
OTT_PATH    = os.path.join(BASE_DIR, 'Data', 'ott_combined.csv')
NETFLIX_PATH= os.path.join(BASE_DIR, 'Data', 'netflix_titles.csv')
TV_PATH     = os.path.join(BASE_DIR, 'Data', 'tv_shows.csv')

# ── Platform colour map (used by frontend) ───────────────────────────────────
PLATFORM_COLORS = {
    'Netflix':            '#e50914',
    'Amazon Prime Video': '#00a8e1',
    'JioHotstar':         '#1a237e',
    'SonyLIV':            '#003087',
    'Zee5':               '#8b5cf6',
    'Apple TV+':          '#555555',
    'MX Player':          '#ff6600',
    'Lionsgate Play':     '#c41230',
    'aha':                '#f5c518',
    'Sun Nxt':            '#ff8c00',
    'Hoichoi':            '#e91e63',
    'Discovery+':         '#0068ef',
}

# ── Load & Merge Data ─────────────────────────────────────────────────────────
def load_data():
    frames = []

    # ── Primary: TMDB live data (ott_combined.csv) ────────────────────────────
    if os.path.exists(OTT_PATH):
        print("Loading live OTT data from ott_combined.csv ...")
        ott = pd.read_csv(OTT_PATH)
        ott = ott.rename(columns={
            'genres':       'listed_in',
            'overview':     'description',
            'rating':       'imdb_score',
        })
        ott['country']   = ott.get('country', 'Unknown')
        ott['director']  = 'Unknown'
        ott['cast']      = ''
        ott['duration']  = ''
        ott['age_rating']= ''
        ott['release_year'] = pd.to_numeric(ott['release_year'], errors='coerce')
        ott['listed_in'] = ott['listed_in'].fillna('')
        ott['description'] = ott['description'].fillna('')
        ott['language']  = ott['language'].fillna('')
        ott['fetched_at']= ott['fetched_at'].fillna('')
        frames.append(ott)

    # ── Fallback: Netflix CSV (always load for richer genre/director data) ────
    if os.path.exists(NETFLIX_PATH):
        print("Loading Netflix CSV ...")
        nf = pd.read_csv(NETFLIX_PATH)
        nf = nf.rename(columns={'listed_in': 'listed_in'})
        nf['platform']   = 'Netflix'
        nf['imdb_score'] = np.nan
        nf['language']   = ''
        nf['popularity'] = 0.0
        nf['vote_count'] = 0
        nf['tmdb_id']    = np.nan
        nf['fetched_at'] = ''
        nf['date_added'] = pd.to_datetime(nf['date_added'], errors='coerce')
        nf['release_year'] = pd.to_numeric(nf['release_year'], errors='coerce')
        nf['listed_in']  = nf['listed_in'].fillna('')
        nf['description']= nf['description'].fillna('')
        nf['director']   = nf['director'].fillna('Unknown')
        nf['cast']       = nf['cast'].fillna('')
        nf['country']    = nf['country'].fillna('Unknown')
        nf['rating']     = nf['rating'].fillna('Not Rated')
        nf = nf.rename(columns={'rating': 'age_rating'})
        nf['duration']   = nf['duration'].fillna('')

        # Don't double-count Netflix if ott_combined already has it
        if os.path.exists(OTT_PATH):
            pass   # ott_combined already has Netflix — skip CSV to avoid duplication
        else:
            frames.append(nf)

    if not frames:
        raise RuntimeError("No data files found in Data/")

    df = pd.concat(frames, ignore_index=True)

    # Ensure core columns exist
    for col in ['title','type','platform','listed_in','description',
                'release_year','age_rating','duration','director',
                'country','cast','imdb_score','language',
                'popularity','vote_count','fetched_at']:
        if col not in df.columns:
            df[col] = ''

    df['platform']   = df['platform'].fillna('Unknown')
    df['listed_in']  = df['listed_in'].fillna('')
    df['description']= df['description'].fillna('')
    df['imdb_score'] = pd.to_numeric(df['imdb_score'], errors='coerce')
    df['release_year']= pd.to_numeric(df['release_year'], errors='coerce')
    df['features']   = (df['listed_in'] + ' ' + df['platform'] + ' ' + df['type']).str.lower()

    print(f"Data loaded: {len(df):,} rows across {df['platform'].nunique()} platforms")
    return df

df = load_data()

# ── TF-IDF (lazy) ─────────────────────────────────────────────────────────────
_tfidf_matrix = None
_tfidf_titles = None

def get_similarity():
    global _tfidf_matrix, _tfidf_titles
    if _tfidf_matrix is None:
        tfidf = TfidfVectorizer(stop_words='english')
        _tfidf_matrix = tfidf.fit_transform(df['features'])
        _tfidf_titles = df['title'].str.lower().tolist()
    return _tfidf_matrix, _tfidf_titles

# ── Helpers ───────────────────────────────────────────────────────────────────
def filter_df(platform='All', content_type='All'):
    filtered = df.copy()
    if platform != 'All':
        filtered = filtered[filtered['platform'] == platform]
    if content_type != 'All':
        filtered = filtered[filtered['type'] == content_type]
    return filtered

# ─────────────────────────────────────────────────────────────────────────────
#  API ENDPOINTS
# ─────────────────────────────────────────────────────────────────────────────

@app.route('/api/meta')
def meta():
    """Returns dataset metadata: last fetch date, source, total rows."""
    last_fetch = ''
    if 'fetched_at' in df.columns:
        dates = df['fetched_at'].dropna().replace('', np.nan).dropna()
        if not dates.empty:
            last_fetch = dates.max()
    return jsonify({
        'last_fetch':   last_fetch or 'N/A',
        'source':       'TMDB (live)' if os.path.exists(OTT_PATH) else 'Netflix CSV',
        'total_titles': len(df),
    })


@app.route('/api/stats')
def stats():
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform)
    genres_set = set()
    for g in filtered['listed_in']:
        for genre in str(g).split(','):
            genres_set.add(genre.strip())
    genres_set.discard('')
    return jsonify({
        'total':     len(filtered),
        'movies':    int((filtered['type'] == 'Movie').sum()),
        'tv_shows':  int((filtered['type'] == 'TV Show').sum()),
        'platforms': int(df['platform'].nunique()),
        'genres':    len(genres_set),
        'countries': int(filtered['country'].nunique()) if 'country' in filtered.columns else 0,
    })


@app.route('/api/platforms')
def platforms():
    """Per-platform title counts, for the platform selector."""
    counts = df.groupby('platform').size().reset_index(name='count')
    result = []
    for _, row in counts.sort_values('count', ascending=False).iterrows():
        p = row['platform']
        result.append({
            'platform': p,
            'count':    int(row['count']),
            'color':    PLATFORM_COLORS.get(p, '#888888'),
        })
    return jsonify(result)


@app.route('/api/genres')
def genres():
    platform     = request.args.get('platform', 'All')
    content_type = request.args.get('type', 'All')
    top_n        = int(request.args.get('top', 20))
    filtered     = filter_df(platform, content_type)

    genre_counts = {}
    for g_str in filtered['listed_in']:
        for g in str(g_str).split(','):
            g = g.strip()
            if g:
                genre_counts[g] = genre_counts.get(g, 0) + 1
    sorted_g = sorted(genre_counts.items(), key=lambda x: x[1], reverse=True)[:top_n]
    return jsonify([{'genre': g, 'count': c} for g, c in sorted_g])


@app.route('/api/platform_compare')
def platform_compare():
    """Top N genres broken down per platform — for the radar/grouped bar chart."""
    top_n = int(request.args.get('top', 8))

    # Get global top genres
    global_counts = {}
    for g_str in df['listed_in']:
        for g in str(g_str).split(','):
            g = g.strip()
            if g:
                global_counts[g] = global_counts.get(g, 0) + 1
    top_genres = [g for g, _ in sorted(global_counts.items(), key=lambda x: x[1], reverse=True)[:top_n]]

    # Per-platform counts for each top genre
    result = {'genres': top_genres, 'platforms': {}}
    for platform in df['platform'].unique():
        pf = df[df['platform'] == platform]
        pcounts = {}
        for g_str in pf['listed_in']:
            for g in str(g_str).split(','):
                g = g.strip()
                if g in top_genres:
                    pcounts[g] = pcounts.get(g, 0) + 1
        total = len(pf) or 1
        result['platforms'][platform] = {
            'color':  PLATFORM_COLORS.get(platform, '#888888'),
            'counts': [pcounts.get(g, 0) for g in top_genres],
            'pct':    [round(pcounts.get(g, 0) / total * 100, 1) for g in top_genres],
        }
    return jsonify(result)


@app.route('/api/trend')
def trend():
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform).dropna(subset=['release_year'])
    filtered = filtered[filtered['release_year'] >= 2000]
    grouped  = filtered.groupby(['release_year', 'type']).size().reset_index(name='count')
    result   = {}
    for _, row in grouped.iterrows():
        year = int(row['release_year'])
        t    = row['type']
        if year not in result:
            result[year] = {'year': year, 'Movie': 0, 'TV Show': 0}
        result[year][t] = int(row['count'])
    return jsonify(sorted(result.values(), key=lambda x: x['year']))


@app.route('/api/platform_trend')
def platform_trend():
    """Returns number of titles released per year for each platform since 2010."""
    filtered = df.dropna(subset=['release_year'])
    filtered = filtered[filtered['release_year'] >= 2010]
    grouped  = filtered.groupby(['release_year', 'platform']).size().reset_index(name='count')
    
    result = {}
    platforms = sorted(df['platform'].unique())
    for _, row in grouped.iterrows():
        year = int(row['release_year'])
        plat = row['platform']
        if year not in result:
            result[year] = {'year': year}
            for p in platforms:
                result[year][p] = 0
        result[year][plat] = int(row['count'])
    return jsonify(sorted(result.values(), key=lambda x: x['year']))


def get_rating_category(score):
    if pd.isna(score) or score == 0.0:
        return 'Unrated'
    elif score >= 8.0:
        return 'Exceptional (8.0+)'
    elif score >= 7.0:
        return 'Very Good (7.0-7.9)'
    elif score >= 6.0:
        return 'Average (6.0-6.9)'
    elif score >= 5.0:
        return 'Mediocre (5.0-5.9)'
    else:
        return 'Poor (<5.0)'


@app.route('/api/ratings')
def ratings():
    platform     = request.args.get('platform', 'All')
    content_type = request.args.get('type', 'All')
    filtered     = filter_df(platform, content_type)
    
    # If the database has imdb_score (which TMDB discover data maps rating to), use score category
    if 'imdb_score' in filtered.columns and filtered['imdb_score'].notna().any():
        scores = filtered['imdb_score'].fillna(0.0)
        categories = scores.apply(get_rating_category)
        rc = categories.value_counts()
        order = ['Exceptional (8.0+)', 'Very Good (7.0-7.9)', 'Average (6.0-6.9)', 'Mediocre (5.0-5.9)', 'Poor (<5.0)', 'Unrated']
        result = []
        for cat in order:
            if cat in rc:
                result.append({'rating': cat, 'count': int(rc[cat])})
        return jsonify(result)
        
    col          = 'age_rating' if 'age_rating' in filtered.columns else 'rating'
    rc           = filtered[col].value_counts().head(12)
    return jsonify([{'rating': r, 'count': int(c)} for r, c in rc.items() if str(r).strip()])


@app.route('/api/languages')
def languages():
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform)
    if 'language' not in filtered.columns:
        return jsonify([])
    lang_map = {
        'en': 'English', 'hi': 'Hindi', 'ta': 'Tamil', 'te': 'Telugu',
        'ml': 'Malayalam', 'kn': 'Kannada', 'mr': 'Marathi', 'bn': 'Bengali',
        'ja': 'Japanese', 'ko': 'Korean', 'fr': 'French', 'es': 'Spanish',
        'de': 'German', 'it': 'Italian', 'pt': 'Portuguese', 'zh': 'Chinese',
        'ar': 'Arabic', 'tr': 'Turkish', 'ru': 'Russian', 'th': 'Thai',
    }
    lc = filtered['language'].value_counts().head(15)
    return jsonify([{'lang_code': l, 'language': lang_map.get(l, l.upper()), 'count': int(c)}
                    for l, c in lc.items() if l])


@app.route('/api/top_rated')
def top_rated():
    platform     = request.args.get('platform', 'All')
    content_type = request.args.get('type', 'All')
    limit        = int(request.args.get('limit', 10))
    filtered     = filter_df(platform, content_type)
    if 'imdb_score' not in filtered.columns:
        return jsonify([])
    top = (filtered[filtered['vote_count'] >= 50]
           .sort_values('imdb_score', ascending=False)
           .head(limit))
    cols = [c for c in ['title','type','platform','listed_in','imdb_score',
                        'release_year','language','overview','description'] if c in top.columns]
    return jsonify(top[cols].fillna('').to_dict(orient='records'))


@app.route('/api/genre_detail')
def genre_detail():
    genre    = request.args.get('genre', 'Drama')
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform)
    filtered = filtered[filtered['listed_in'].str.contains(genre, case=False, na=False)]
    by_year  = (filtered.dropna(subset=['release_year'])
                        .groupby('release_year').size()
                        .reset_index(name='count'))
    by_platform = filtered.groupby('platform').size().sort_values(ascending=False).head(8)
    return jsonify({
        'genre':       genre,
        'total':       len(filtered),
        'movies':      int((filtered['type'] == 'Movie').sum()),
        'tv_shows':    int((filtered['type'] == 'TV Show').sum()),
        'by_year':     [{'year': int(r['release_year']), 'count': int(r['count'])} for _, r in by_year.iterrows()],
        'by_platform': [{'platform': p, 'count': int(c), 'color': PLATFORM_COLORS.get(p,'#888')}
                        for p, c in by_platform.items()],
    })


@app.route('/api/all_genres')
def all_genres():
    genres_set = set()
    for g in df['listed_in']:
        for genre in str(g).split(','):
            genres_set.add(genre.strip())
    return jsonify(sorted([g for g in genres_set if g]))


@app.route('/api/recommend')
def recommend():
    genre        = request.args.get('genre', '')
    platform     = request.args.get('platform', 'All')
    content_type = request.args.get('type', 'All')
    limit        = int(request.args.get('limit', 12))
    search_title = request.args.get('title', '').strip()

    if not search_title:
        filtered = filter_df(platform, content_type)
        if genre:
            filtered = filtered[filtered['listed_in'].str.contains(genre, case=False, na=False)]
        cols = ['title','type','platform','listed_in','imdb_score',
                'release_year','age_rating','duration','description','language']
        cols = [c for c in cols if c in filtered.columns]
        results = filtered.head(limit)[cols].fillna('Unknown')
        return jsonify({'status': 'filter_results', 'search_title': '', 'results': results.to_dict(orient='records'), 'suggestions': []})

    matrix, titles = get_similarity()
    search_lower = search_title.lower()

    if search_lower in titles:
        idx    = titles.index(search_lower)
        scores = cosine_similarity(matrix[idx], matrix).flatten()
        top_idx = scores.argsort()[::-1][1:limit + 30]
        similar = df.iloc[top_idx].copy()
        if platform != 'All':
            similar = similar[similar['platform'] == platform]
        if content_type != 'All':
            similar = similar[similar['type'] == content_type]
        if genre:
            similar = similar[similar['listed_in'].str.contains(genre, case=False, na=False)]
        similar = similar.head(limit)
        cols = ['title','type','platform','listed_in','imdb_score',
                'release_year','age_rating','duration','description','language']
        cols = [c for c in cols if c in similar.columns]
        return jsonify({'status': 'found', 'search_title': search_title,
                        'results': similar[cols].fillna('Unknown').to_dict(orient='records'),
                        'suggestions': []})

    # Cold start
    all_t = df['title'].tolist()
    fuzzy = difflib.get_close_matches(search_title, all_t, n=5, cutoff=0.4)
    partial = df[df['title'].str.lower().str.contains(search_lower, na=False)]['title'].head(5).tolist()
    seen, combined = set(), []
    for t in fuzzy + partial:
        if t.lower() not in seen:
            seen.add(t.lower()); combined.append(t)
    return jsonify({'status': 'not_found', 'search_title': search_title,
                    'results': [], 'suggestions': combined})


@app.route('/api/search')
def search():
    q = request.args.get('q', '').lower()
    if len(q) < 2:
        return jsonify([])
    matches = df[df['title'].str.lower().str.contains(q, na=False)]['title'].head(10).tolist()
    return jsonify(matches)


@app.route('/api/countries')
def countries():
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform)
    if 'country' not in filtered.columns:
        return jsonify([])
    cc = {}
    for c_str in filtered['country']:
        for c in str(c_str).split(','):
            c = c.strip()
            if c and c.lower() not in ('unknown', 'nan', ''):
                cc[c] = cc.get(c, 0) + 1
    sc = sorted(cc.items(), key=lambda x: x[1], reverse=True)[:15]
    return jsonify([{'country': c, 'count': cnt} for c, cnt in sc])


@app.route('/api/release_years')
def release_years():
    platform = request.args.get('platform', 'All')
    filtered = filter_df(platform)
    filtered = filtered[filtered['release_year'] >= 2000].dropna(subset=['release_year'])
    grouped  = filtered.groupby('release_year').size().reset_index(name='count')
    return jsonify([{'year': int(r['release_year']), 'count': int(r['count'])} for _, r in grouped.iterrows()])


# ── Serve static frontend ─────────────────────────────────────────────────────
@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('static', path)


if __name__ == '__main__':
    print("CineScope Multi-OTT running at http://localhost:5000")
    app.run(debug=True, port=5000)
