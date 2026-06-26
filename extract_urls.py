#!/usr/bin/env python3
"""Extract Google Maps URLs from Takeout-style CSV file(s)."""

import argparse
import csv
import sys
from pathlib import Path


def extract_urls_from_csv(csv_path: Path) -> list[str]:
    urls = []
    with csv_path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        if "URL" not in (reader.fieldnames or []):
            raise SystemExit(
                f"{csv_path}: CSV must have a URL column "
                "(Takeout format: Title,Note,URL,Tags,Comment)"
            )

        for row in reader:
            url = (row.get("URL") or "").strip()
            if url.startswith("https://www.google.com/maps/"):
                urls.append(url)

    return urls


def extract_urls(path: Path) -> list[str]:
    seen: set[str] = set()
    urls: list[str] = []

    def add(new_urls: list[str]) -> None:
        for url in new_urls:
            if url not in seen:
                seen.add(url)
                urls.append(url)

    if path.is_file():
        if path.suffix.lower() == ".csv":
            add(extract_urls_from_csv(path))
        else:
            for line in path.read_text(encoding="utf-8").splitlines():
                url = line.strip()
                if url.startswith("https://www.google.com/maps/"):
                    add([url])
        return urls

    if not path.is_dir():
        raise SystemExit(f"Path not found: {path}")

    saved_dir = path / "Saved"
    search_dir = saved_dir if saved_dir.is_dir() else path
    csv_files = sorted(search_dir.glob("*.csv"))
    if not csv_files:
        raise SystemExit(f"No CSV files found in {search_dir}")

    for csv_path in csv_files:
        add(extract_urls_from_csv(csv_path))

    return urls


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", help="CSV file, URL text file, or directory")
    parser.add_argument(
        "-o", "--output", default="places.txt", help="Output file (default: places.txt)"
    )
    args = parser.parse_args()

    urls = extract_urls(Path(args.path))
    if not urls:
        raise SystemExit("No Google Maps URLs found")

    Path(args.output).write_text("\n".join(urls) + "\n", encoding="utf-8")
    print(f"Wrote {len(urls)} URL(s) to {args.output}", file=sys.stderr)


if __name__ == "__main__":
    main()
