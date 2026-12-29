"""Run with python -m unittest discover -s tests -v from the repository root."""
from pathlib import Path
import unittest
from tools.validate import validate

ROOT = Path(__file__).resolve().parents[1]
PROPOSAL = ROOT / "proposals/examples/transcript-analysis"
FIXTURES = ROOT / "tests/fixtures/v02"


class DraftTests(unittest.TestCase):
    def check(self, xml, error=None, warning=None):
        ds = validate(xml.encode() if isinstance(xml, str) else xml)
        errors = {d.code for d in ds if d.severity == "error"}
        warnings = {d.code for d in ds if d.severity == "warning"}
        if error:
            self.assertIn(error, errors, ds)
        else:
            self.assertFalse(errors, ds)
        if warning:
            self.assertIn(warning, warnings, ds)

    def test_rosetta_stone(self):
        for p in sorted(PROPOSAL.glob("*.jml")):
            with self.subTest(fixture=p.name):
                self.check(p.read_bytes())

    def test_migrated_smart_porch(self):
        self.check((ROOT / "examples/v0.2/smart-porch.jml").read_bytes())

    def test_legacy_unchanged_not_silently_upgraded(self):
        self.check((ROOT / "examples/smart-porch.jml").read_bytes(), "VERSION")

    def test_valid_fixtures(self):
        for p in sorted((FIXTURES / "valid").glob("*.jml")):
            with self.subTest(fixture=p.name):
                self.check(p.read_bytes())

    def test_invalid_fixtures(self):
        for p in sorted((FIXTURES / "invalid").glob("*.jml")):
            with self.subTest(fixture=p.name):
                # File name begins with expected diagnostic code followed by "--".
                self.check(p.read_bytes(), p.name.split("--")[0])

    def test_schema_and_xml(self):
        for xml in ['<routine id="r" version="0.2"><line character="a"></routine>',
                    '<analysis id="r" version="0.2"/>',
                    '<routine id="r" version="0.2"><events/></routine>',
                    '<transcript id="r" version="0.2"><line character="a"><pause ms="5"/></line></transcript>',
                    '<routine id="r" version="0.2"><line character="a" start-ms="0" end-ms="5"/></routine>',
                    '<routine id="r" version="0.2">loose words</routine>',
                    '<routine id="r" version="0.2" mystery="yes"/>',
                    '<routine xmlns="urn:unrecognized" id="r" version="0.2"/>']:
            with self.subTest(xml=xml):
                self.check(xml, "XML" if "</routine>" in xml and '<line character="a"></routine>' in xml else "SCHEMA")

    def test_doctype_rejected(self):
        self.check('<!DOCTYPE routine [<!ENTITY x "hello">]><routine id="r" version="0.2"/>', "DOCTYPE")

    def test_explicit_cycle(self):
        self.check('<routine id="r" version="0.2"><react id="a" character="c" emote="sad" after="b.end"/><react id="b" character="c" emote="sad" after="a.end"/></routine>', "ANCHOR_CYCLE")

    def test_reference_order_and_multiple_confidences(self):
        a = (PROPOSAL / "package.jml").read_text()
        self.check(a.replace('target="#phrase"', 'target="#cb"'), "REFERENCE_TARGET")
        self.check(a.replace('target="#phrase"', 'target="#parcel-tracking"'), "REFERENCE_TARGET")
        self.check(a.replace('id="cb">', 'id="cb" refers-to="#phrase">'), "REFERENCE_FORM")
        self.check(a.replace('target="#parcel-tracking"', 'target="urn:external:subject"'), warning="EXTERNAL_REFERENCE")

    def test_timings(self):
        a = (PROPOSAL / "calendar-a.jml").read_text()
        self.check(a.replace('end-ms="1800">I bought', 'end-ms="3600">I bought'), "SPAN_BOUNDS")
        self.check(a.replace('start-ms="1800" end-ms="2350"', 'start-ms="2350" end-ms="1800"'), "INTERVAL")
        self.check(a.replace('end-ms="6100"', 'end-ms="6600"'), "TIME_BOUNDS")
        self.check(a.replace('start-ms="1800" end-ms="2350"', 'start-ms="1750" end-ms="2350"'), warning="PAUSE_OVERLAP")
        # Half-open adjacent intervals are valid.
        self.check(a)

    def test_absence_capture_independent(self):
        d = (PROPOSAL / "duo.jml").read_text()
        self.check(d.replace('start-ms="3300" end-ms="4350"', 'start-ms="7400" end-ms="7500"'), "CAPTURE_CONFLICT")
        self.check(d.replace('start-ms="3300" end-ms="4350"', 'start-ms="7400" end-ms="7500" review-status="suggested"'), warning="CAPTURE_CONFLICT")
        self.check(d.replace('start-ms="3300" end-ms="4350"', 'start-ms="5800" end-ms="6100"'), "OBSERVATION_CONFLICT")
        self.check(d.replace('start-ms="5650" end-ms="7350"', 'start-ms="8050" end-ms="8250"'), warning="CROSSES_EDIT")
        self.check(d.replace('status="unavailable" start-ms="7350"', 'status="degraded" start-ms="7350"').replace('start-ms="3300" end-ms="4350"', 'start-ms="7400" end-ms="7500"'), "CAPTURE_CONFLICT")
        self.check(d.replace('status="absent" refers-to', 'status=" absent " refers-to'), "TOKEN")

    def test_channel_and_participant_scope(self):
        p = (PROPOSAL / "package.jml").read_text()
        # A visual dropout must not invalidate audible laughter.
        self.check(p)
        self.check(p.replace('start-ms="8200" end-ms="9700"', 'start-ms="9900" end-ms="10000"'), "CAPTURE_CONFLICT")
        self.check(p.replace('start-ms="8200" end-ms="9700"', 'start-ms="9900" end-ms="10000" review-status="suggested"'), warning="CAPTURE_CONFLICT")
        self.check(p.replace('character="comic" status="unavailable"', 'character="crowd" status="unavailable"').replace('start-ms="8200" end-ms="9700"', 'start-ms="9900" end-ms="10000"'))
        self.check(p.replace('status="unavailable" start-ms="9800"', 'status="degraded" start-ms="9800"').replace('start-ms="8200" end-ms="9700"', 'start-ms="9900" end-ms="10000"'), warning="DEGRADED_CAPTURE")

    def test_unknown_rights_not_inferred(self):
        d = (PROPOSAL / "duo.jml").read_text()
        self.check(d.replace('status="unknown"', 'status="granted"', 1), "PERMISSION_EVIDENCE")
        self.check(d.replace('action="publish-aggregates" status="unknown"', 'action="publish-aggregates" status="granted" scope="annotation" evidence="urn:synthetic:license"'))
        self.check(d.replace('action="publish-aggregates" status="unknown"', 'action="publish-aggregates" status="unknown"/><permission action="publish-aggregates" status="not-granted"'), warning="PERMISSION_CONFLICT")

    def test_omitted_text(self):
        d = (PROPOSAL / "duo.jml").read_text().replace('text-status="omitted"/>', 'text-status="omitted">Invented words</line>')
        self.check(d, "OMITTED_TEXT")

    def test_capture_point(self):
        d = (PROPOSAL / "duo.jml").read_text()
        self.check(d.replace('at-ms="8100"', 'start-ms="8000" end-ms="8100"'), "CAPTURE_TIME")
        self.check(d.replace('at-ms="8100"', 'at-ms="8500"'), "TIME_BOUNDS")

    def test_speech_envelope_is_not_word_timing(self):
        a = (PROPOSAL / "calendar-a.jml").read_text()
        self.check(a.replace('<setup id="s1" start-ms="0" end-ms="1800">', '<setup id="s1">'))
        a = a.replace('<pause id="gap"', '<capture-issue channel="speech" status="unavailable" type="dropout" start-ms="1800" end-ms="2350"/><pause id="gap"')
        self.check(a, "CAPTURE_CONFLICT")


if __name__ == "__main__":
    unittest.main()
