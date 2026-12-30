/**
 * JML 0.2 pilot — browser-first XML -> portable JSON tree.
 * Parsing is not XSD/semantic validation. No source URI is fetched.
 */
export const AST_VERSION = "0.1";
export class JmlParseError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "JmlParseError";
    this.code = code;
  }
}
// Match complete comments, CDATA and processing instructions first so a
// literal <!DOCTYPE in those constructs isn't mistaken for a declaration.
function containsDoctype(xml) {
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE\b/g;
  return [...xml.matchAll(tokens)].some(m => m[0].startsWith("<!DOCTYPE"));
}
function toTree(node) {
  switch (node.nodeType) {
    case 1: { // Element
      if (node.namespaceURI || node.prefix ||
          [...node.attributes].some(a => a.namespaceURI || a.prefix)) {
        throw new JmlParseError("NAMESPACE", "The 0.2 pilot uses unqualified names; namespaces/extensions are not supported.");
      }
      return {
        type: "element",
        name: node.localName || node.nodeName,
        attributes: Object.fromEntries([...node.attributes].map(a => [a.name, a.value])),
        children: [...node.childNodes].map(toTree),
      };
    }
    case 3: return { type: "text", value: node.nodeValue };
    case 4: return { type: "cdata", value: node.nodeValue };
    case 7: return { type: "pi", target: node.target, value: node.data };
    case 8: return { type: "comment", value: node.nodeValue };
    default: throw new JmlParseError("XML_NODE", `Unsupported XML node type: ${node.nodeType}`);
  }
}

/** An injected standards-compatible DOMParser constructor is supported. */
export function parseJml(xml, { DOMParser: Parser = globalThis.DOMParser } = {}) {
  if (typeof xml !== "string") throw new TypeError("JML input must be an XML string");
  if (containsDoctype(xml)) throw new JmlParseError("DOCTYPE", "DTDs and entity declarations are not permitted.");
  if (/^\uFEFF?<\?xml\s+version\s*=\s*["'](?!1\.0["'])/.test(xml)) {
    throw new JmlParseError("XML_VERSION", "JML 0.2 uses XML 1.0.");
  }
  if (typeof Parser !== "function") {
    throw new JmlParseError("XML_PARSER_REQUIRED", "Use a browser DOMParser or supply a compatible XML DOMParser.");
  }
  let doc;
  try {
    doc = new Parser().parseFromString(xml, "application/xml");
  } catch (error) {
    throw new JmlParseError("XML", "Malformed XML. " + String(error?.message ?? error).slice(0, 400));
  }
  if (doc.doctype) throw new JmlParseError("DOCTYPE", "DTDs and entity declarations are not permitted.");
  const root = doc.documentElement;
  // Native DOMParser returns an XML document containing a parsererror on
  // malformed XML; some injected engines may throw instead.
  const parseError = doc.getElementsByTagNameNS?.("http://www.mozilla.org/newlayout/xml/parsererror.xml", "parsererror")?.[0];
  if (!root || parseError || root.localName === "parsererror") {
    throw new JmlParseError("XML", "Malformed XML. " + (parseError?.textContent || root?.textContent || "").slice(0, 400));
  }
  if (root.namespaceURI || root.prefix) throw new JmlParseError("NAMESPACE", "JML 0.2 pilot roots have no namespace.");
  if (!["routine", "transcript"].includes(root.localName)) {
    throw new JmlParseError("ROOT", "Expected a routine or transcript root.");
  }
  if (root.getAttribute("version") !== "0.2") {
    throw new JmlParseError("VERSION", "Expected version 0.2. Migrate earlier versions explicitly.");
  }
  const beforeRoot = [], afterRoot = [];
  let seen = false;
  for (const node of doc.childNodes) {
    if (node === root) { seen = true; continue; }
    (seen ? afterRoot : beforeRoot).push(toTree(node));
  }
  return { astVersion: AST_VERSION, beforeRoot, root: toTree(root), afterRoot };
}

// XML 1.0 NCName: no colon, appropriate for the unqualified pilot syntax.
// Names parsed by the native DOM already satisfy this; this also guards edits.
const nameStart = "A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}";
const ncName = new RegExp(`^[${nameStart}][${nameStart}0-9.\\-\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$`, "u");
function xmlName(name) {
  if (typeof name !== "string" || !ncName.test(name)) throw new JmlParseError("XML_NAME", "Invalid unqualified XML name: " + name);
  return name;
}
function xmlString(value) {
  if (typeof value !== "string" || /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value)) {
    throw new JmlParseError("XML_CHAR", "Value is not valid XML 1.0 character data.");
  }
  return value;
}
const escapeText = value => xmlString(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
const escapeAttr = value => escapeText(value).replaceAll('"', "&quot;").replaceAll("\t", "&#9;").replaceAll("\n", "&#10;");
function serializeNode(node) {
  switch (node.type) {
    case "element": {
      const name = xmlName(node.name);
      if (Object.hasOwn(node.attributes, "xmlns")) throw new JmlParseError("NAMESPACE", "Namespaces are not supported.");
      const attributes = Object.entries(node.attributes).map(([k, v]) => ` ${xmlName(k)}="${escapeAttr(v)}"`).join("");
      return node.children.length
        ? `<${name}${attributes}>${node.children.map(serializeNode).join("")}</${name}>`
        : `<${name}${attributes}/>`;
    }
    case "text": return escapeText(node.value);
    case "cdata":
      if (xmlString(node.value).includes("]]>")) throw new JmlParseError("CDATA", "CDATA cannot contain ]]>");
      return "<![CDATA[" + node.value + "]]>";
    case "comment":
      if (xmlString(node.value).includes("--") || node.value.endsWith("-")) throw new JmlParseError("COMMENT", "Invalid XML comment.");
      return "<!--" + node.value + "-->";
    case "pi":
      if (xmlName(node.target).toLowerCase() === "xml" || xmlString(node.value).includes("?>")) throw new JmlParseError("PI", "Invalid XML processing instruction.");
      return "<?" + node.target + (node.value ? " " + node.value : "") + "?>";
    default: throw new JmlParseError("AST_NODE", "Unknown AST node type: " + node.type);
  }
}
export function serializeJml(ast) {
  if (ast?.astVersion !== AST_VERSION || !["routine", "transcript"].includes(ast?.root?.name) ||
      ast.root.attributes.version !== "0.2") {
    throw new JmlParseError("AST_VERSION", "Expected the JML 0.2 pilot AST.");
  }
  for (const node of [...ast.beforeRoot, ...ast.afterRoot]) {
    if (!["comment", "pi"].includes(node.type) && !(node.type === "text" && !node.value.trim())) {
      throw new JmlParseError("AST_ROOT", "Only comments, processing instructions and whitespace can surround the root.");
    }
  }
  // XML semantic round trip, not byte-for-byte lexical preservation.
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    [...ast.beforeRoot, ast.root, ...ast.afterRoot].map(serializeNode).join("");
}
