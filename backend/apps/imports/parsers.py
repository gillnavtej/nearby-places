"""File parsing for bulk upload: encoding, BOM, separators, headers, JSON shape (BU-1..BU-9)."""

import csv
import io
import json

REQUIRED = ["name", "category", "latitude", "longitude"]
OPTIONAL = ["rating", "metadata", "additional_categories"]
KNOWN = set(REQUIRED + OPTIONAL)


class FileProblem(Exception):
    def __init__(self, message, code="invalid_file", details=None, status_code=400):
        super().__init__(message)
        self.message, self.code, self.details, self.status_code = message, code, details, status_code


def decode(raw: bytes) -> str:
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        raise FileProblem("This file is UTF-16. Save as CSV UTF-8 and try again.", code="invalid_encoding")
    try:
        return raw.decode("utf-8-sig")  # strips BOM (BU-2)
    except UnicodeDecodeError as exc:
        raise FileProblem("This file is not UTF-8. Save as CSV UTF-8 and try again.", code="invalid_encoding") from exc


def detect_format(file_name: str, text: str) -> str:
    name = (file_name or "").lower()
    if name.endswith(".json"):
        return "json"
    if name.endswith(".csv"):
        return "csv"
    return "json" if text.lstrip()[:1] in ("[", "{") else "csv"


def parse(text: str, fmt: str):
    """Returns (rows, warnings). Each row is a dict with a 'line' key."""
    return _parse_json(text) if fmt == "json" else _parse_csv(text)


def _parse_csv(text):
    if not text.strip():
        raise FileProblem("No rows found in this file.", code="empty_file")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")  # BU-3
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ","
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        header = next(reader)
    except StopIteration as exc:
        raise FileProblem("No rows found in this file.", code="empty_file") from exc
    header = [h.strip().lower() for h in header]
    missing = [c for c in REQUIRED if c not in header]
    if missing:
        raise FileProblem(
            f"Missing columns: {', '.join(missing)}. Download the template.",
            details={"missing": missing, "expected": REQUIRED + OPTIONAL},
        )
    extra = [h for h in header if h and h not in KNOWN]
    warnings = [{"code": "extra_columns", "columns": extra}] if extra else []  # BU-4
    rows = []
    for line_no, values in enumerate(reader, start=2):
        if not any(v.strip() for v in values):
            continue
        row = {header[i]: values[i].strip() for i in range(min(len(header), len(values))) if header[i] in KNOWN}
        row["line"] = line_no
        rows.append(row)
    if not rows:
        raise FileProblem("No rows found in this file.", code="empty_file")
    return rows, warnings


def _parse_json(text):
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise FileProblem(
            f"Invalid JSON at line {exc.lineno}, column {exc.colno}.",
            code="invalid_json",
            details={"line": exc.lineno, "column": exc.colno},
        ) from exc
    if not isinstance(data, list):
        raise FileProblem("Expected a JSON array of services.", code="invalid_json")  # BU-9
    if not data:
        raise FileProblem("No rows found in this file.", code="empty_file")
    rows, extra = [], set()
    for i, item in enumerate(data, start=1):
        if not isinstance(item, dict):
            rows.append({"line": i, "_invalid": "Each item must be an object."})
            continue
        row = {k.lower(): v for k, v in item.items() if k.lower() in KNOWN}
        extra.update(k for k in item if k.lower() not in KNOWN)
        row["line"] = i
        rows.append(row)
    missing = [c for c in REQUIRED if not any(c in r for r in rows)]
    if missing:
        raise FileProblem(
            f"Missing fields: {', '.join(missing)}. Download the template.",
            details={"missing": missing, "expected": REQUIRED + OPTIONAL},
        )
    warnings = [{"code": "extra_columns", "columns": sorted(extra)}] if extra else []
    return rows, warnings
