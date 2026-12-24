#!/usr/bin/env python3
"""Lead CSV Cleaning & Deduplication Pipeline (Python 3 Standard Library Only).

Reads a messy B2B leads CSV, normalizes names, emails, phone numbers, and
company labels, deduplicates records by lowercase email (backfilling missing
fields from duplicate occurrences), drops invalid/empty rows, and exports:
  1. cleaned_leads.csv
  2. cleaning_report.json (plus prints the JSON summary to stdout)
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
WHITESPACE_RE = re.compile(r"\s+")
DIGITS_RE = re.compile(r"\D+")

OUTPUT_FIELDS = ["full_name", "email", "phone", "company", "source"]


def collapse_spaces(value: str) -> str:
    return WHITESPACE_RE.sub(" ", (value or "").strip())


def normalize_name(raw: str) -> str:
    cleaned = collapse_spaces(raw)
    if not cleaned:
        return ""
    tokens = []
    for token in cleaned.split(" "):
        if "'" in token:
            parts = token.split("'")
            tokens.append("'".join(p.capitalize() if p else "" for p in parts))
        else:
            tokens.append(token.capitalize())
    return " ".join(tokens)


def normalize_company(raw: str) -> str:
    cleaned = collapse_spaces(raw)
    if not cleaned:
        return ""
    if cleaned.islower():
        return " ".join(
            word.upper() if word.rstrip(".") in {"hq", "llc", "io"} else word.capitalize()
            for word in cleaned.split(" ")
        )
    return cleaned


def normalize_email(raw: str) -> Tuple[str, bool]:
    cleaned = collapse_spaces(raw).lower()
    if not cleaned or not EMAIL_RE.match(cleaned):
        return "", False
    return cleaned, True


def normalize_phone(raw: str) -> Tuple[str, str]:
    """Normalize US/NANP 10- or 11-digit numbers to +1-XXX-XXX-XXXX.

    Returns (formatted_phone, status) where status is one of:
    'empty', 'normalized', 'unchanged', or 'invalid'.
    """
    cleaned = collapse_spaces(raw)
    if not cleaned:
        return "", "empty"

    digits = DIGITS_RE.sub("", cleaned)
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]

    if len(digits) == 10:
        formatted = f"+1-{digits[0:3]}-{digits[3:6]}-{digits[6:10]}"
        status = "unchanged" if formatted == cleaned else "normalized"
        return formatted, status

    return "", "invalid"


def clean_leads(input_path: Path) -> Tuple[List[Dict[str, str]], Dict[str, object]]:
    with input_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        raw_rows = list(reader)

    deduped: Dict[str, Dict[str, str]] = {}
    stats = {
        "input_file": input_path.name,
        "processed_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "raw_rows": len(raw_rows),
        "clean_rows": 0,
        "duplicates_merged": 0,
        "dropped_blank_rows": 0,
        "dropped_invalid_email": 0,
        "emails_standardized": 0,
        "phones_normalized": 0,
        "invalid_phones_cleared": 0,
        "names_standardized": 0,
    }

    for row in raw_rows:
        if not any(collapse_spaces(v) for v in row.values()):
            stats["dropped_blank_rows"] += 1
            continue

        raw_email = row.get("email", "")
        email, is_valid_email = normalize_email(raw_email)
        if not is_valid_email:
            stats["dropped_invalid_email"] += 1
            continue
        if email != raw_email:
            stats["emails_standardized"] += 1

        raw_name = row.get("full_name", "")
        full_name = normalize_name(raw_name)
        if full_name and full_name != raw_name:
            stats["names_standardized"] += 1

        raw_phone = row.get("phone", "")
        phone, phone_status = normalize_phone(raw_phone)
        if phone_status == "normalized":
            stats["phones_normalized"] += 1
        elif phone_status == "invalid":
            stats["invalid_phones_cleared"] += 1

        company = normalize_company(row.get("company", ""))
        source = collapse_spaces(row.get("source", "")).lower()

        record = {
            "full_name": full_name,
            "email": email,
            "phone": phone,
            "company": company,
            "source": source,
        }

        if email in deduped:
            stats["duplicates_merged"] += 1
            existing = deduped[email]
            for field in ("full_name", "phone", "company", "source"):
                if not existing[field] and record[field]:
                    existing[field] = record[field]
        else:
            deduped[email] = record

    cleaned_list = list(deduped.values())
    stats["clean_rows"] = len(cleaned_list)
    return cleaned_list, stats


def write_outputs(
    cleaned_rows: List[Dict[str, str]],
    stats: Dict[str, object],
    output_csv: Path,
    report_json: Path,
) -> None:
    with output_csv.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=OUTPUT_FIELDS)
        writer.writeheader()
        writer.writerows(cleaned_rows)

    with report_json.open("w", encoding="utf-8") as fh:
        json.dump(stats, fh, indent=2)
        fh.write("\n")


def parse_args() -> argparse.Namespace:
    script_dir = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Clean, normalize, and deduplicate a messy B2B leads CSV."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=script_dir / "sample_messy_leads.csv",
        help="Path to raw messy CSV file.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=script_dir / "cleaned_leads.csv",
        help="Path to write cleaned CSV file.",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=script_dir / "cleaning_report.json",
        help="Path to write JSON audit summary.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    cleaned_rows, stats = clean_leads(args.input)
    write_outputs(cleaned_rows, stats, args.output, args.report)
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
