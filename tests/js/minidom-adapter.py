"""Test-only DOM bridge for hosts without a browser binary.

Python's stdlib XML DOM supplies real parsed nodes. This exercises the same
JS XML-to-tree and serializer logic, but is not a browser conformance test.
"""
import json
import sys
from xml.dom import minidom


def convert(node):
    record = {
        "nodeType": node.nodeType,
        "nodeName": node.nodeName,
        "nodeValue": node.nodeValue,
        "childNodes": [convert(child) for child in node.childNodes],
    }
    if node.nodeType == node.ELEMENT_NODE:
        record["localName"] = node.localName
        record["namespaceURI"] = node.namespaceURI
        record["prefix"] = node.prefix
        record["attributes"] = [
            {"name": a.name, "value": a.value, "prefix": a.prefix, "namespaceURI": a.namespaceURI}
            for a in node.attributes.values()
        ]
    if node.nodeType == node.PROCESSING_INSTRUCTION_NODE:
        record["target"], record["data"] = node.target, node.data
    return record


try:
    doc = minidom.parseString(sys.stdin.buffer.read())
    print(json.dumps({"ok": True, "childNodes": [convert(node) for node in doc.childNodes]}))
except Exception as exc:
    print(json.dumps({"ok": False, "message": str(exc)}))
