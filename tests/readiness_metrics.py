"""Summarize local Lighthouse runs. No network requests."""
from pathlib import Path
import json
import statistics
import sys

def summarize(root):
    for device in ["desktop", "mobile"]:
        rows = []
        for path in sorted(root.glob(device+"[0-9].json")):
            data = json.loads(path.read_text(encoding="utf8"))
            audits = data["audits"]
            req = audits["network-requests"]["details"]["items"]
            assert all(r["url"].startswith(("https://127.0.0.1:", "data:")) for r in req)
            row = {k: round(v["score"]*100) for k,v in data["categories"].items()}
            for key in ["first-contentful-paint","largest-contentful-paint","speed-index","total-blocking-time","cumulative-layout-shift","server-response-time","mainthread-work-breakdown"]:
                row[key] = audits.get(key,{}).get("numericValue",0)
            row["script ms"] = sum(r["scripting"] for r in audits["bootup-time"]["details"]["items"])
            row["requests"] = len(req)
            row["bytes"] = sum(r["transferSize"] for r in req)
            rows.append(row)
        if rows:
            print(device,len(rows))
            for k in rows[0]:
                values = [r[k] for r in rows]
                print(k,*(round(fn(values),5) for fn in (min,statistics.median,max)))
        for path in root.glob(device+"*-0.trace.json"):
            events = json.loads(path.read_text(encoding="utf8"))["traceEvents"]
            tasks = [e for e in events if e["name"]=="RunTask" and e.get("dur",0)>50000]
            for t in sorted(tasks,key=lambda e:-e["dur"])[:3]:
                children = [e for e in events if e["pid"]==t["pid"] and e["tid"]==t["tid"] and t["ts"]<=e["ts"]<t["ts"]+t["dur"] and e.get("dur",0)>1000 and e!=t]
                print("Task",round(t["dur"]/1000),[(e["name"],round(e["dur"]/1000)) for e in sorted(children,key=lambda e:-e["dur"])[:5]])

if __name__ == "__main__":
    summarize(Path(sys.argv[1]))
