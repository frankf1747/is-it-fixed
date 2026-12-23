"""What a city meant by "closed". Often it doesn't mean the problem was fixed."""

import re
from functools import lru_cache

from .clean import Report

# Codes are stored in small files, so their order here must never change. Add new ones at the end.
OUTCOMES = ("done", "nothing", "access", "violation", "moved", "silence", "unsaid", "warm")

_DUPLICATE = re.compile(r"duplicat|\bdup\b|request already exists|received an earlier complaint", re.I)

# The first match wins, so the exceptions come before the everyday phrases they contain.
_RULES = [(code, re.compile(pattern, re.I)) for code, pattern in (
    ("silence", r"no.response"),
    ("access", r"unable to complete|not able to complete"),
    ("warm", r"outside temperature was"),  # the heat law doesn't apply above 55 degrees, so there was nothing to enforce
    ("nothing", r"passed inspection|it passed|no violations were issued"),
    ("violation", r"violations? (?:was|were) (?:issued|identified)|issued (?:a notice of )?violation|found violations|gave the business a violation"
                  r"|violation was issued"),
    ("nothing", r"did ?n.t issue a violation|did not violate|did not find|didn.t see|found no|no (?:condition|violation|dsny|evidence|criminal)"
                r"|no graffiti was found|not necessary|not out\b|no work needed|no action required|appears safe"),
    ("access", r"not able to (?:gain access|access)|could ?n.t (?:confirm|enter)|could not (?:access|locate|conduct)|unable.to.(?:locate|confirm)"
               r"|not accessible|insufficient.information|not at curb"),
    ("moved", r"refer|transferred|jurisdiction|not in (?:.* )?scope|falls under the responsibility|not an agency|private (?:street|property)|maintenance unit"),
    ("unsaid", r"conducted or attempted|cancel|surveillance|more information about"),
    ("done", r"complet|repaired|restored|corrected|(?:condition|problem) was fixed|removed|cleaned|collected|painted|resolved|addressed the issue"
             r"|already serviced|service provided"),
)]


@lru_cache(maxsize=100_000)
def outcome(note: str) -> str:
    return next((code for code, pattern in _RULES if pattern.search(note)), "unsaid")


@lru_cache(maxsize=100_000)
def _says_duplicate(note: str) -> bool:
    return bool(_DUPLICATE.search(note))


def is_duplicate(report: Report) -> bool:
    return report.closed is not None and _says_duplicate(report.note)


def without_duplicates(reports: list[Report]) -> list[Report]:
    """Closing a duplicate is paperwork: the original may still be open. Chicago leaves them out too."""
    return [r for r in reports if not is_duplicate(r)]
