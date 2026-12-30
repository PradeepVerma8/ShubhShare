"""Read standard Nginx combined logs locally. Emit only aggregate counts."""
import collections
import datetime as dt
import gzip
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit


def source(ref):
    try:
        host = urlsplit(ref).hostname
    except ValueError:
        return "unknown"
    if not host:
        return "unknown"
    for label, domains in {
        "internal": "shubhshare.online",
        "search": "google.com google.co.in bing.com duckduckgo.com yahoo.com ecosia.org",
        "social": "facebook.com instagram.com linkedin.com t.co x.com reddit.com whatsapp.com youtube.com",
    }.items():
        if any(host == d or host.endswith("." + d) for d in domains.split()):
            return label
    return "external"


def main(root):
    today = dt.datetime.now(dt.timezone.utc).date()
    daily = collections.defaultdict(collections.Counter)
    unreadable = skipped = files = 0
    for path in root.glob("access.log*"):
        if not path.is_file() or path.is_symlink():
            continue
        try:
            reader = gzip.open if path.suffix == ".gz" else open
            with reader(path, "rt", errors="replace") as stream:
                files += 1
                for line in stream:
                    match = re.search(r'\[([^]]+)\] "[^"]*" \d{3} [\d-]+ "([^"]*)" "([^"]*)"', line)
                    if not match:
                        skipped += 1
                        continue
                    stamp, ref, agent = match.groups()
                    try:
                        day = dt.datetime.strptime(stamp, "%d/%b/%Y:%H:%M:%S %z").astimezone(dt.timezone.utc).date()
                    except ValueError:
                        skipped += 1
                        continue
                    if 0 <= (today - day).days < 30:
                        counts = daily[day]
                        counts["requests"] += 1
                        counts[source(ref)] += 1
                        if re.search("bot|spider|crawler|curl/|wget/|headless|python-requests", agent, re.I):
                            counts["likely_automated_subset"] += 1
        except (OSError, EOFError):
            unreadable += 1
    print("Files", files, "read errors", unreadable, "unparsed lines", skipped)
    print("UTC HTTP requests including assets. Missing dates have no observed records.")
    for day in sorted(daily):
        print(day, dict(daily[day]))
    for days in (7, 30):
        total = sum((c for day, c in daily.items() if (today-day).days < days), collections.Counter())
        print(days, "days", dict(total) or "NO DATA")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "/var/log/nginx"))
