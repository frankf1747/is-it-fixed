import pytest
from factories import rep

from fixed.forecast import History, known_on
from fixed.outcomes import OUTCOMES, is_duplicate, outcome, without_duplicates
from datetime import date


@pytest.mark.parametrize("note, want", [
    ("HPD responded to a complaint of no heat or hot water in the building. An occupant of the building confirmed heat and hot water had been restored when", "done"),
    ("The Department of Housing Preservation and Development was not able to gain access to your apartment or others in the building to inspect", "access"),
    ("HPD responded to a complaint of no heat or hot water. Heat was not required at the time of the inspection because the outside temperature was above 55. No violations were issued.", "warm"),
    ("HPD conducted an inspection of this complaint. The conditions observed by the inspector did not violate the housing laws enforced by HPD.", "nothing"),
    ("HPD inspected this condition so the complaint has been closed. Violations were issued. The law provides the property owner time to correct the condition(s).", "violation"),
    ("The Department of Housing Preservation and Development was not able to gain access to your apartment. However, HPD was able to verify that heat was inadequate by inspecting another apartment and a violation was issued.", "violation"),
    ("The Department of Housing Preservation and Development (HPD) didn't issue a violation. The outside temperature was 55 degrees or above.", "warm"),
    ("The Department of Housing Preservation and Development (HPD) called the number you gave in your complaint. Someone at that number said the condition was fixed.", "done"),
    ("The Department of Housing Preservation and Development conducted or attempted to conduct an inspection. More information about inspection results can be found through HPD's website", "unsaid"),
    ("The Department of Health and Mental Hygiene found violations on the property you reported. Follow-up inspections will be scheduled.", "violation"),
    ("The Department of Health and Mental Hygiene inspected the property you reported and did not find any violations at the time of the inspection. The property passed inspection.", "nothing"),
    ("An inspection of the property was conducted and it passed with minor violations found.", "nothing"),
    ("The Department of Health and Mental Hygiene closed this complaint and referred it to another agency because it was not within its jurisdiction.", "moved"),
    ("The Department of Sanitation investigated this complaint and issued a Notice of Violation.", "violation"),
    ("The Department of Sanitation investigated this complaint and no DSNY related conditions/violations were observed. Location will be referred to the appropriate agency", "nothing"),
    ("The City has removed the graffiti from this property.", "done"),
    ("The City inspected the property for cleaning, but no graffiti was found.", "nothing"),
    ("The Department of Transportation inspected this complaint and repaired the problem.", "done"),
    ("The Department of Transportation inspected this complaint and did not find the reported problem.", "nothing"),
    ("Service Request status for this request is available on the Department of Transportation's website.", "unsaid"),
    ("AR-Request Completed", "done"), ("QC-Item Not Out", "nothing"), ("C-Closed", "unsaid"), ("CANC-Cancelled", "unsaid"),
    ("1003-Referral to External Department", "moved"), ("SARH-SAR completed-Hot", "done"), ("Completed", "done"),
    ("case_resolved - Resolved", "done"), ("Case Resolved - No Work Needed", "nothing"), ("case_resolved -", "done"),
    ("unable_to_locate -", "access"), ("case_transferred - Your request falls under the responsibility of The United States Postal Service", "moved"),
    ("no_response - Per process - cases are closed 30 days after assignment.", "silence"),
    ("case_resolved - closed: No response from PG & E- Graffiti in 10 days", "silence"),
    ("case_cancelled - Not in scope", "moved"), ("", "unsaid"), ("something new", "unsaid"),
    ("The Department of Housing Preservation and Development was unable to complete the inspection.", "access"),
])
def test_what_the_city_said_in_one_word(note, want):
    assert outcome(note) == want and want in OUTCOMES


@pytest.mark.parametrize("note", [
    "This complaint is a duplicate of a building-wide condition already reported by another tenant. The original complaint is still open",
    "This service request was closed because the Department of Health and Mental Hygiene received an earlier complaint about the same location.",
    "The Department of Sanitation found an open service request already exists for the same location.",
    "B-Duplicated Request", "DUP-Duplicate SR", "case_is_a_duplicate - ", "Case Resolved - duplicate 1234",
    "case_cancelled - Maximo Service Request has been cancelled. Memo:Complex outage. Duplicate of 311-2000328115",
])
def test_a_duplicate_is_paperwork_not_a_fix(note):
    assert is_duplicate(rep("2026-12-01", "2026-12-02", note=note))
    assert without_duplicates([rep("2026-12-01", "2026-12-02", note=note), rep("2026-12-01")]) == [rep("2026-12-01")]


def test_a_report_is_only_a_duplicate_once_the_city_has_said_so():
    """Standing on December 2, nobody knows yet what the city will answer on December 5."""
    later = rep("2026-12-01", "2026-12-05", note="DUP-Duplicate SR")
    (then,) = known_on([later], date(2026, 12, 2))
    assert then.closed is None and then.note == "" and not is_duplicate(then)


def test_codes_keep_their_places_because_saved_files_refer_to_them_by_number():
    assert OUTCOMES[:7] == ("done", "nothing", "access", "violation", "moved", "silence", "unsaid")
