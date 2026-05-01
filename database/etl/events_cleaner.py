from pathlib import Path
from urllib.parse import urlparse
import argparse
import html
import re

import pandas as pd


# Location keyword lists for Victoria / out-of-scope classification

VICTORIA_TERMS = [
    "victoria", "melbourne", "melbourne cbd",
    "yarra dandenong ranges", "gippsland", "yarra valley",
    "mornington peninsula", "phillip island",
    "great ocean road", "great ocean rd", "otway ranges",
    "daylesford", "ballarat", "bendigo", "geelong",
    "albert park", "st kilda", "carlton", "brighton", "clayton",
    "northcote", "southbank", "richmond", "brunswick",
    "north melbourne", "elsternwick", "south yarra", "prahran",
    "fitzroy", "docklands", "footscray", "hawthorn",
    "belgrave", "monbulk", "birregurra", "lorne",
]

OUT_OF_SCOPE_TERMS = [
    # NSW
    "new south wales", "nsw", "sydney", "darling harbour", "waverley",
    "glebe", "chippendale", "cronulla", "central coast", "wyong",
    "hunter region", "hunter valley", "newcastle", "riverina",
    "griffith", "wagga wagga", "maitland", "orana", "wellington",
    "queanbeyan", "queanbeyan east", "snowy monaro", "hawkesbury",
    "manning valley", "taree", "port macquarie", "port macquarie area",
    "batemans bay", "eurobodalla coast", "tweed heads", "tweed area",
    "tuncurry", "great lakes", "forster area", "tamworth",
    "katoomba", "blue mountains", "parkes", "central west", "boggabilla",
    "southern tablelands", "armidale", "illawarra",
    "the rocks", "pyrmont", "newtown", "surry hills", "marrickville",
    "moore park", "penrith",
    # QLD
    "queensland", "brisbane", "toowoomba", "logan", "gold coast",
    "fortitude valley", "new farm", "south brisbane", "toowong",
    "surfers paradise", "nerang",
    "rockhampton region", "yeppoon", "hervey bay", "pialba",
    # SA
    "south australia", "adelaide", "barossa valley", "angaston", "goodwood",
    # WA
    "western australia", "perth", "fremantle", "subiaco", "inglewood",
    "northbridge", "rockingham", "kalamunda",
    "mandurah", "kalgoorlie", "broome", "wa east", "wa north",
    "dunsborough", "busselton dunsborough",
    # TAS
    "tasmania", "hobart", "launceston",
    # ACT
    "australian capital territory", "act", "canberra",
    "greenway", "bruce", "tuggeranong",
    # NT
    "northern territory", "darwin",
    # virtual
    "virtual location", "online virtual",
]

# Melbourne bounding box (approximate greater Melbourne area)
MELBOURNE_BBOX = {"lat_min": -38.6, "lat_max": -37.1, "lng_min": 144.2, "lng_max": 145.9}

TEXT_COLUMNS = [
    "event_id", "name", "url", "datetime_summary", "restrictions",
    "description", "category", "venue_name", "venue_address",
    "location_summary", "ticket_link", "image_url",
]
BOOL_COLUMNS = ["is_free", "is_cancelled", "is_sold_out"]
NUMERIC_COLUMNS = ["price_min", "price_max", "lat", "lng"]
DATETIME_COLUMNS = ["datetime_start", "datetime_end"]


# Text helpers

def _clean_text(value):
    if pd.isna(value):
        return ""
    text = html.unescape(str(value))
    text = text.replace("\xa0", " ").replace("\ufffd", " ")
    text = text.replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"\s+", " ", text).strip()


def _normalize_key(value):
    text = _clean_text(value).lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _find_first_term(text, terms):
    for t in terms:
        if t in text:
            return t
    return ""


def _parse_event_datetime(value):
    text = _clean_text(value)
    if not text:
        return pd.NaT
    for fmt in ["%d-%m-%Y %H.%M", "%d-%m-%Y %H:%M", "%d-%m-%Y"]:
        try:
            return pd.to_datetime(text, format=fmt)
        except (ValueError, TypeError):
            continue
    return pd.to_datetime(text, errors="coerce", dayfirst=True)


def _parse_url_location(url):
    raw = _clean_text(url)
    if not raw:
        return ""
    parts = [p for p in urlparse(raw).path.split("/") if p]
    loc_parts = parts[2:] if len(parts) > 2 else []
    normalized = [_normalize_key(p.replace("-", " ")) for p in loc_parts]
    return " ".join(p for p in normalized if p)


# Scope classification

def _classify_row(row):
    loc_text = _normalize_key(" ".join([
        row.get("venue_name", ""),
        row.get("venue_address", ""),
        row.get("location_summary", ""),
    ]))
    url_text = _parse_url_location(row.get("url", ""))

    if "virtual" in loc_text or "online" in loc_text or "virtual" in url_text:
        return "virtual_or_online"

    if _find_first_term(loc_text, OUT_OF_SCOPE_TERMS):
        return "exclude"
    if _find_first_term(loc_text, VICTORIA_TERMS):
        return "keep"
    if _find_first_term(url_text, OUT_OF_SCOPE_TERMS):
        return "exclude"
    if _find_first_term(url_text, VICTORIA_TERMS):
        return "keep"

    lat, lng = row.get("lat"), row.get("lng")
    if pd.notna(lat) and pd.notna(lng):
        bb = MELBOURNE_BBOX
        if bb["lat_min"] <= lat <= bb["lat_max"] and bb["lng_min"] <= lng <= bb["lng_max"]:
            return "keep"

    return "review"


# Core cleaning functions

def _read_csv(path):
    with open(path, "r", encoding="utf-8", errors="replace", newline="") as f:
        return pd.read_csv(f)


def _normalize_events(df):
    df = df.copy()
    df["source_row_id"] = range(len(df))

    for col in TEXT_COLUMNS:
        if col in df.columns:
            df[col] = df[col].apply(_clean_text)

    for col in BOOL_COLUMNS:
        if col in df.columns:
            df[col] = df[col].astype(str).str.strip().str.upper().map(
                {"TRUE": True, "FALSE": False}
            )

    for col in NUMERIC_COLUMNS:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    for col in DATETIME_COLUMNS:
        if col in df.columns:
            df[col] = df[col].apply(_parse_event_datetime)

    return df


def _filter_victoria(df):
    df = df.copy()
    df["_scope"] = df.apply(_classify_row, axis=1)
    kept = df[df["_scope"] == "keep"].drop(columns=["_scope"]).copy()
    kept = kept.sort_values(
        ["datetime_start", "event_id", "source_row_id"], na_position="last"
    ).reset_index(drop=True)
    kept.insert(0, "event_row_id", range(len(kept)))
    return kept


# Public API

def clean_events(events_csv):
    """
    Clean raw events CSV and filter to Victoria/Melbourne events.

    Parameters
    ----------
    events_csv : str or Path
        Path to the raw events CSV pulled from the website.

    Returns
    -------
    events_df : pd.DataFrame
        Cleaned Victoria/Melbourne events ready to push to RDS.
    """
    raw_events = _read_csv(events_csv)
    normalized = _normalize_events(raw_events)
    events_df = _filter_victoria(normalized)
    return events_df


# CLI entry point

def main():
    parser = argparse.ArgumentParser(description="Clean Melbourne events data")
    parser.add_argument("--events", required=True, help="Path to events CSV")
    parser.add_argument("--out", default="./cleaned", help="Output directory")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    events_df = clean_events(args.events)
    events_df.to_csv(out_dir / "events_cleaned.csv", index=False, encoding="utf-8-sig")
    print(f"events_cleaned.csv  -> {len(events_df)} rows")
    print(f"Output directory: {out_dir.resolve()}")


if __name__ == "__main__":
    main()
