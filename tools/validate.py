"""Provisional JML 0.2 XSD + semantic validator. No media or URI retrieval."""
from __future__ import annotations

import argparse
import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from lxml import etree

SCHEMA_PATH = Path(__file__).resolve().parents[1] / "schema" / "jml-0.2.xsd"
SCHEMA = etree.XMLSchema(etree.parse(str(SCHEMA_PATH)))
SPANS = {"setup", "misdirect", "punch", "tag", "callback", "button", "premise", "topper"}
MATERIAL = SPANS | {"routine", "transcript", "scene", "bit", "joke", "beat", "line", "attitude", "delivery"}
CUES = {"pause", "react", "emote", "sfx", "look", "hold"}
SINGLETONS = {"source", "participants", "references", "usage", "events", "performance-context", "recording-context"}
ABS_URI = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$")
DELAY = re.compile(r"^[0-9]+ms$")


@dataclass(frozen=True)
class Diagnostic:
    code: str
    severity: str
    line: int
    message: str


def parse(data):
    # External resources and entity expansion are not part of JML.
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False)
    return etree.fromstring(data, parser)


def validate(data: bytes) -> list[Diagnostic]:
    """Validate 0.2 XML bytes. Warnings retain questionable evidence for review."""
    out = []
    def report(code, node, msg, severity="error"):
        out.append(Diagnostic(code, severity, node.sourceline or 0, msg))

    try:
        root = parse(data)
    except etree.XMLSyntaxError as ex:
        return [Diagnostic("XML", "error", ex.lineno or 0, str(ex))]
    if root.getroottree().docinfo.doctype:
        report("DOCTYPE", root, "DTDs and entities are not supported")
        return out
    if root.get("version") == "0.1":
        report("VERSION", root, "0.1 remains an experimental draft; migrate explicitly to validate as 0.2")
        return out
    if not SCHEMA.validate(root):
        return [Diagnostic("SCHEMA", "error", x.line, x.message) for x in SCHEMA.error_log]

    nodes = [n for n in root.iter() if isinstance(n.tag, str)]
    order = {n: i for i, n in enumerate(nodes)}
    ids = {n.get("id").strip(): n for n in nodes if n.get("id") is not None}
    transcript = root.tag == "transcript"
    parties = {n.get("id").strip(): n for n in root.findall("participants/participant")}

    def inherited(n, key):
        for p in [n, *n.iterancestors()]:
            if p.get(key) is not None:
                return p.get(key).strip()
        return None

    def pending(n):
        # A reviewed child cannot establish a confirmed event in a pending parent.
        return any(p.get("review-status") == "suggested" for p in [n, *n.iterancestors()])

    def interval(n):
        if n.get("start-ms") is None or n.get("end-ms") is None:
            return None
        a, b = int(n.get("start-ms")), int(n.get("end-ms"))
        return (a, b) if a < b else None

    def overlap(a, b):
        return a is not None and b is not None and a[0] < b[1] and b[0] < a[1]

    def resolve_local(n, value, code="REFERENCE"):
        if not value.startswith("#") or value[1:] not in ids:
            report(code, n, f"Unresolved local target: {value}")
            return None
        return ids[value[1:]]

    def reference(owner, n, target, kind):
        if target.startswith("#"):
            dest = resolve_local(n, target)
            if dest is None:
                return
            if kind == "internal":
                if dest.tag not in MATERIAL or dest is owner:
                    report("REFERENCE_TARGET", n, "Internal links must point to distinct local material")
                elif owner.tag == "callback":
                    if (order[dest] >= order[owner] or dest in owner.iterancestors()):
                        report("CALLBACK_ORDER", n, "A callback must refer to earlier material, not its own container")
                    elif interval(dest) and interval(owner) and interval(dest)[0] >= interval(owner)[0]:
                        report("CALLBACK_ORDER", n, "Timed callback antecedent must begin earlier")
            elif dest.tag != "subject":
                report("REFERENCE_TARGET", n, "A local contextual/intertextual link must target a subject")
        elif not ABS_URI.fullmatch(target):
            report("REFERENCE_URI", n, "Expected #local-id or an absolute external URI")
        elif kind == "internal":
            report("REFERENCE_TARGET", n, "Internal links are local; use contextual/intertextual for external links")
        else:
            report("EXTERNAL_REFERENCE", n, "External identifier retained, not fetched or verified", "warning")

    for name in SINGLETONS:
        if len(root.findall(name)) > 1:
            report("SINGLETON", root, f"At most one {name} is allowed")

    source = root.find("source")
    duration = int(source.get("duration-ms")) if source is not None and source.get("duration-ms") is not None else None
    if source is not None:
        if not ABS_URI.fullmatch(source.get("uri").strip()) or not source.get("edition").strip():
            report("SOURCE", source, "Source needs an absolute identifier and nonempty edition")
    if root.get("material-ref") is not None and not ABS_URI.fullmatch(root.get("material-ref").strip()):
        report("MATERIAL_REF", root, "material-ref must be an absolute identifier")

    canonical_tokens = {"version", "id", "character", "role", "status", "review-status",
                        "certainty", "channel", "format", "edited", "text-status", "action",
                        "scope", "intent", "target", "after", "delay", "type", "citation"}
    for n in nodes:
        for key in sorted(canonical_tokens.intersection(n.attrib)):
            if key == "intent" and n.tag != "usage" or key == "target" and n.tag in {"joke", "look"} or key == "citation" and n.tag in {"source", "subject"}:
                continue  # free descriptive text, not a controlled token
            if not n.get(key).strip() or n.get(key) != n.get(key).strip():
                report("TOKEN", n, f"{key} needs a nonempty value without surrounding whitespace")
        # Schema enforces unique xs:ID values; use canonical spelling for local references.
        if n.get("id") is not None and n.get("id") != n.get("id").strip():
            report("ID", n, "IDs must not contain surrounding whitespace")
        char = n.get("character")
        if char is not None and (transcript or root.find("participants") is not None):
            if char not in parties:
                report("PARTICIPANT", n, f"Undeclared participant: {char}")
        if n.tag in SPANS and any(p.tag in SPANS for p in n.iterancestors()):
            report("SPAN_NESTING", n, "Semantic spans cannot nest; use adjacent spans or delivery wrappers")
        if n.tag == "attitude":
            for k in ("ire", "energy", "confidence"):
                if k in n.attrib:
                    try:
                        good = 0 <= float(n.get(k)) <= 1
                    except ValueError:
                        good = False
                    if not good:
                        report("ATTITUDE_RANGE", n, f"{k} must be a number from 0 to 1")

        if n.get("refers-to") is not None:
            links = n.get("refers-to").split()
            if not links or len(links) != len(set(links)):
                report("REFERENCE_FORM", n, "Shorthand needs one or more distinct local targets")
            if n.findall("reference"):
                report("REFERENCE_FORM", n, "Use shorthand or detailed references, not both")
            for target in links:
                reference(n, n, target, "internal")
        if n.tag == "reference":
            reference(n.getparent(), n, n.get("target").strip(), n.get("type"))
        detailed = [(r.get("type"), r.get("target").strip()) for r in n.findall("reference")]
        if len(detailed) != len(set(detailed)):
            report("REFERENCE_FORM", n, "Duplicate detailed reference")

        if n.tag == "line" and n.get("text-status") == "omitted" and "".join(n.itertext()).strip():
            report("OMITTED_TEXT", n, "Omitted line cannot contain text")
        if n.tag == "credit":
            if n.get("status", "known") == "known" and not n.get("name", "").strip():
                report("CREDIT", n, "Known credit needs a name")
            if n.get("citation", "").startswith("#"):
                dest = resolve_local(n, n.get("citation"), "CITATION")
                if dest is not None and dest.tag != "citation":
                    report("CITATION", n, "Credit citation must reference a citation record")
        if n.tag in {"permission", "credit"} and n.get("target"):
            resolve_local(n, n.get("target"), "SCOPE")
        if n.tag == "permission" and n.get("target", "").startswith("#"):
            dest = ids.get(n.get("target")[1:])
            scope = n.get("scope")
            if dest is not None and (scope == "material" and dest.tag not in MATERIAL or scope == "recording" and dest.tag != "source"):
                report("SCOPE", n, "Permission target does not match declared scope")
        if n.tag == "permission" and n.get("status") == "granted":
            if not n.get("scope") or not n.get("evidence", "").strip():
                report("PERMISSION_EVIDENCE", n, "A grant requires explicit scope and evidence; validator does not verify legal rights")

        a, b, at = n.get("start-ms"), n.get("end-ms"), n.get("at-ms")
        if a is not None or b is not None or at is not None:
            if source is None:
                report("TIME_SOURCE", n, "Timed transcript requires a cited source edition")
            if at is not None:
                if a is not None or b is not None:
                    report("INTERVAL", n, "Use a point or an interval, not both")
                if duration is not None and int(at) > duration:
                    report("TIME_BOUNDS", n, "Point exceeds source duration")
            elif interval(n) is None:
                report("INTERVAL", n, "Provide both boundaries with end strictly greater than start")
            else:
                span = interval(n)
                if duration is not None and span[1] > duration:
                    report("TIME_BOUNDS", n, "Interval exceeds source duration")
                for parent in n.iterancestors():
                    outer = interval(parent)
                    if outer and not (outer[0] <= span[0] < span[1] <= outer[1]):
                        report("SPAN_BOUNDS", n, "Timed child falls outside timed ancestor")
                        break
        if n.tag == "capture-issue":
            if n.get("status") == "discontinuous":
                if at is None or a is not None or b is not None:
                    report("CAPTURE_TIME", n, "Discontinuity must use at-ms only")
            elif at is not None or interval(n) is None:
                report("CAPTURE_TIME", n, "Capture impairment needs a positive interval")

    declarations = {}
    for n in root.findall("usage/permission"):
        key = (n.get("action"), n.get("scope"), n.get("target"))
        if key in declarations and declarations[key] != n.get("status"):
            report("PERMISSION_CONFLICT", n, "Conflicting declarations require rights review, not automatic permission", "warning")
        declarations[key] = n.get("status")

    if not transcript:
        # Explicit dependencies only; full sequence/parallel scheduling belongs to #2.
        edges = {}
        for n in nodes:
            if n.get("delay") is not None and not DELAY.fullmatch(n.get("delay")):
                report("DELAY", n, "Delay must be nonnegative integer milliseconds, e.g. 400ms")
            if n.get("after") is not None:
                anchor, dot, edge = n.get("after").rpartition(".")
                dest = ids.get(anchor)
                if not dot or edge not in {"start", "end"} or dest is None or dest.tag not in MATERIAL | CUES:
                    report("ANCHOR", n, "Anchor must be a local material/cue ID followed by .start or .end")
                elif dest is n or dest in n.iterdescendants() or (edge == "end" and dest in n.iterancestors()):
                    report("ANCHOR_CYCLE", n, "Cue cannot depend on itself, its descendant, or its containing element's end")
                else:
                    edges[n] = dest
        for n in edges:
            seen = set()
            p = n
            while p in edges:
                if p in seen:
                    report("ANCHOR_CYCLE", n, "Explicit timing dependency cycle")
                    break
                seen.add(p)
                p = edges[p]
        return out

    impairments = root.findall("events/capture-issue")
    observations = root.findall("events/audience-response") + root.findall("events/action") + root.findall("events/pause")
    speech = [n for n in nodes if n.tag in SPANS | {"line", "delivery", "attitude"} and interval(n)]
    # Line envelopes can include silence; explicit timed subspans are stronger evidence.
    for n in observations + speech:
        channel = "visual" if n.tag == "action" else "audience" if n.tag == "audience-response" else "speech"
        char = inherited(n, "character")
        negative = n.get("status") == "absent"
        for issue in impairments:
            affected = issue.get("channel") in {channel, "all"} or (issue.get("channel") == "audio" and channel in {"speech", "audience"})
            scoped = issue.get("character") is None or issue.get("character") == char
            if not affected or not scoped or pending(issue):
                continue
            if issue.get("status") == "discontinuous":
                span = interval(n)
                point = int(issue.get("at-ms")) if issue.get("at-ms") is not None else None
                if span and point is not None and span[0] < point < span[1]:
                    report("CROSSES_EDIT", n, "Observation crosses an edit; do not infer live duration", "warning")
                continue
            if not overlap(interval(n), interval(issue)):
                continue
            if negative or issue.get("status") == "unavailable":
                report("CAPTURE_CONFLICT", n, "Observation cannot establish evidence across this impaired capture interval", "warning" if pending(n) or (n.tag == "line" and not negative) else "error")
            else:
                report("DEGRADED_CAPTURE", n, "Observation overlaps degraded capture; qualify it before using it", "warning")
        context = root.find("recording-context")
        fmt = context.get("format") if context is not None else None
        if (fmt == "audio" and channel == "visual") or (fmt in {"video", "text"} and channel in {"speech", "audience"}):
            report("CAPTURE_FORMAT", n, "Recording format does not supply this evidence channel", "warning" if pending(n) else "error")

    for i, n in enumerate(observations):
        if n.tag not in {"action", "audience-response"}:
            continue
        for other in observations[i+1:]:
            if (n.tag == other.tag and n.get("type") == other.get("type") and n.get("character") == other.get("character")
                and (n.get("status") == "absent") != (other.get("status") == "absent") and overlap(interval(n), interval(other))):
                report("OBSERVATION_CONFLICT", n, "Present and absent observations overlap for same participant/type", "warning" if pending(n) or pending(other) else "error")
    for pause in root.findall("events/pause"):
        for n in speech:
            if n.tag in SPANS and inherited(n, "character") == pause.get("character") and overlap(interval(n), interval(pause)):
                report("PAUSE_OVERLAP", pause, "Pause overlaps timed semantic speech span; review the timestamps", "warning")
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("files", nargs="+", type=Path)
    cli.add_argument("--json", action="store_true", help="Emit structured diagnostic records")
    args = cli.parse_args()
    failed = False
    for path in args.files:
        try:
            diagnostics = validate(path.read_bytes())
        except OSError as ex:
            diagnostics = [Diagnostic("IO", "error", 0, str(ex))]
        failed |= any(d.severity == "error" for d in diagnostics)
        if args.json:
            print(json.dumps({"file": str(path), "diagnostics": [asdict(d) for d in diagnostics]}))
        else:
            for d in diagnostics:
                print(f"{path}:{d.line}: {d.severity} {d.code}: {d.message}")
            if not diagnostics:
                print(f"{path}: valid")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
