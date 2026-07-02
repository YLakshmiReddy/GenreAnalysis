"""
fetch_ott_data.py
-----------------
Fetches live movie & TV show data from TMDB for all major OTT platforms
available in India. Saves to Data/ott_combined.csv (used by app.py).

Run once: python fetch_ott_data.py
Re-run anytime to refresh data.
"""

import requests, json, time, os, csv, urllib3
from datetime import datetime

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI4YmE0YjQxNTE4Mzc3ZGYwNzI0YmUxNzY5NDBiYWE4OCIsIm5iZiI6MTc4MzAwMjAzMi45NTksInN1YiI6IjZhNDY3M2IwZDk0MTMzZjM2MDlkNmE2ZCIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.K_fQkSZc7z_i9q_cEFwAuqmOSWxPnBoQmLGPm2LNEAM'
BASE   = 'https://api.themoviedb.org/3'
REGION = 'IN'

# Major OTT platforms to fetch — ID from TMDB watch-providers for India
PLATFORMS = {
    'Netflix':           8,
    'Amazon Prime Video':119,
    'JioHotstar':        2336,
    'SonyLIV':           237,
    'Zee5':              232,
    'Apple TV+':         350,
    'MX Player':         515,
    'Lionsgate Play':    561,
    'aha':               532,
    'Sun Nxt':           309,
    'Hoichoi':           315,
    'Discovery+':        510,
}

HEADERS = {
    'Authorization': f'Bearer {TOKEN}',
    'Accept': 'application/json',
    'User-Agent': 'CineScope/1.0'
}

session = requests.Session()
session.headers.update(HEADERS)

# ── Helpers ──────────────────────────────────────────────────────────────────

def get(url, params=None, retries=4):
    for attempt in range(retries):
        try:
            r = session.get(url, params=params, timeout=20, verify=False)
            if r.status_code == 429:          # rate-limited
                wait = int(r.headers.get('Retry-After', 10))
                print(f"    Rate limited — waiting {wait}s...")
                time.sleep(wait)
                continue
            r.raise_for_status()
            return r.json()
        except requests.exceptions.ConnectionError:
            if attempt < retries - 1:
                time.sleep(3)
            else:
                return None
        except Exception as e:
            print(f"    Error: {e}")
            return None

def fetch_genre_map():
    """Returns {genre_id: genre_name} for both movies and TV."""
    gmap = {}
    for kind in ('movie', 'tv'):
        data = get(f'{BASE}/genre/{kind}/list', {'language': 'en-US'})
        if data:
            for g in data.get('genres', []):
                gmap[g['id']] = g['name']
    return gmap

def fetch_titles(provider_id, provider_name, genre_map, max_pages=15):
    """
    Fetch up to max_pages*40 titles (movies + TV) for a given provider.
    Returns list of dicts.
    """
    titles = []
    for kind in ('movie', 'tv'):
        print(f"  [{provider_name}] Fetching {kind}s...")
        for page in range(1, max_pages + 1):
            params = {
                'with_watch_providers': provider_id,
                'watch_region':         REGION,
                'sort_by':              'popularity.desc',
                'language':             'en-US',
                'page':                 page,
                'include_adult':        'false',
            }
            data = get(f'{BASE}/discover/{kind}', params)
            if not data or not data.get('results'):
                break

            for item in data['results']:
                genre_names = ', '.join(
                    genre_map.get(gid, '') for gid in item.get('genre_ids', [])
                    if genre_map.get(gid)
                )
                titles.append({
                    'title':        item.get('title') or item.get('name', ''),
                    'type':         'Movie' if kind == 'movie' else 'TV Show',
                    'platform':     provider_name,
                    'genres':       genre_names,
                    'release_year': (item.get('release_date') or item.get('first_air_date') or '')[:4],
                    'rating':       round(item.get('vote_average', 0), 1),
                    'vote_count':   item.get('vote_count', 0),
                    'popularity':   round(item.get('popularity', 0), 2),
                    'overview':     item.get('overview', '')[:400],
                    'language':     item.get('original_language', ''),
                    'tmdb_id':      item.get('id'),
                    'fetched_at':   datetime.now().strftime('%Y-%m-%d'),
                })

            total_pages = data.get('total_pages', 1)
            if page >= min(total_pages, max_pages):
                break

            time.sleep(0.27)   # ~3.7 req/s — well within the 40/10s limit

    return titles

# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    os.makedirs('Data', exist_ok=True)
    out_path = os.path.join('Data', 'ott_combined.csv')

    print("Fetching genre map from TMDB...")
    genre_map = fetch_genre_map()
    print(f"  Got {len(genre_map)} genres.")

    all_titles = []
    seen_ids   = {}   # tmdb_id -> set of platforms (to track multi-platform titles)

    for platform_name, provider_id in PLATFORMS.items():
        print(f"\nFetching: {platform_name} (provider ID={provider_id})")
        titles = fetch_titles(provider_id, platform_name, genre_map, max_pages=20)
        print(f"  -> Got {len(titles)} titles")
        all_titles.extend(titles)

    # Deduplicate: if same TMDB id appears on multiple platforms,
    # keep one row per (tmdb_id, platform) combination.
    deduped = {}
    for t in all_titles:
        key = (t['tmdb_id'], t['platform'])
        deduped[key] = t

    final = list(deduped.values())
    print(f"\nTotal unique (title, platform) rows: {len(final)}")

    # Write CSV
    fieldnames = ['title','type','platform','genres','release_year',
                  'rating','vote_count','popularity','overview',
                  'language','tmdb_id','fetched_at']
    with open(out_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(final)

    print(f"Saved to {out_path}")
    print(f"Fetch complete — data is current as of {datetime.now().strftime('%Y-%m-%d %H:%M')}")


if __name__ == '__main__':
    main()
