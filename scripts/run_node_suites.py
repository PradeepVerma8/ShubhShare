"""Run each Node entry point in a fresh process with isolated output directories."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--portrait", type=Path, default=os.getenv("TEST_PORTRAIT"),
                        help="Synthetic square single-person JPEG for passport_vision")
    args = parser.parse_args()
    if args.rounds < 1 or not args.portrait or not args.portrait.is_file():
        parser.error("Use a positive round count and supply --portrait or TEST_PORTRAIT")
    suites = sorted((ROOT / "tests").glob("*.cjs"))
    output = Path(tempfile.mkdtemp(prefix="shubh-node-"))
    print("Test output", output, flush=True)
    failed = False
    with (output / "results.jsonl").open("w", encoding="utf8") as results:
        for number in range(1, args.rounds + 1):
            for suite in suites:
                folder = output / str(number) / suite.stem
                shots = folder / "screenshots"
                downloads = folder / "downloads"
                shots.mkdir(parents=True)
                downloads.mkdir()
                env = dict(os.environ, PYTHON_DOTENV_DISABLED="1",
                           TEST_PORTRAIT=str(args.portrait.resolve()),
                           TEST_SHOTS=str(shots), TEST_QR_DIR=str(downloads))
                print(number, suite.name, flush=True)
                start = time.monotonic()
                with (folder / "output.log").open("wb") as log:
                    run = subprocess.run(["node", str(suite)], cwd=ROOT, env=env,
                                         stdout=log, stderr=subprocess.STDOUT)
                failed |= run.returncode != 0
                row = dict(round=number, suite=suite.stem, code=run.returncode,
                           seconds=round(time.monotonic() - start, 2))
                print(json.dumps(row), file=results, flush=True)
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
