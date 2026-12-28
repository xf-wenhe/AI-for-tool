"""Shared conservative credential-value detector. No persistence, no I/O.

A field name or ordinary token-usage discussion is not a credential.
ASCII boundaries intentionally allow Chinese/English mixed strings.
"""
import re
import unicodedata
from collections.abc import Mapping

_FIELD = (r"(?:x[-_ ]?token|user[-_ ]?token|access[-_ ]?token|refresh[-_ ]?token|"
          r"session[-_ ]?(?:token|id)|api[-_ ]?key|private[-_ ]?key|"
          r"password|passphrase|credential|secret|authorization|cookie|"
          r"device[-_ ]?id|machine[-_ ]?id|account[-_ ]?id|otp|token|"
          r"密码|口令|令牌|密钥|凭证|验证码|设备ID)")
# Standalone credential names in discussion are not enough; assignment or
# authorization syntax is a stronger signal. Short values are still secrets.
# Negative lookahead permits empty/obvious redaction placeholders.
_VALUE = r"(?![\s]*[\"'\x60]?(?:\[redacted\]|\[凭证\]|<redacted>|<token>|redacted|null|none|undefined|\*{3,})(?![A-Za-z0-9_]))[^\s,;，；。}\]<>\"'\x60]+"
_ASSIGN = (r"(?<![A-Za-z0-9_])" + _FIELD + r"(?![A-Za-z0-9_])"
           r"[\"'\x60]?\s*(?:=|:|：|＝|为|是)\s*[\"'\x60]?" + _VALUE)
# Space-separated credentials occur in logs/CLI headers. Exclude familiar
# discussion terms; e.g. "token usage" or "token count" is normal prose.
_BENIGN = (r"(?:usage|use|count|counts|budget|budgets|limit|limits|statistics|stats|"
           r"cost|costs|consumption|consumed|remaining|spent|allocation|"
           r"length|size|format|field|name|type|validation|handling|"
           r"rotation|management|expiry|expiration|storage|security|"
           r"test|testing|regression|bug|fix|is|was|should|can|will|"
           r"用量|消耗|数量|统计|预算|额度|上限|成本|长度|格式|字段|名称|类型|验证|管理|过期|测试|问题)")
_HEADER = r"(?:x[-_ ]?token|user[-_ ]?token|access[-_ ]?token|refresh[-_ ]?token|session[-_ ]?(?:token|id)|api[-_ ]?key|authorization|cookie|password|passphrase|private[-_ ]?key|otp)"
_SPACE = (r"(?<![A-Za-z0-9_])" + _HEADER + r"(?![A-Za-z0-9_])"
          r"[\"'\x60]?[ \t]+[\"'\x60]?(?!(?:" + _BENIGN + r")(?![A-Za-z0-9_]))" + _VALUE)
_ASSIGN_CN = r"(?:密码|口令|令牌|密钥|凭证|验证码|设备ID)[\"\x27\x60]?\s*(?:=|:|：|＝|为|是)\s*[\"\x27\x60]?" + _VALUE
# A bare token followed by natural language is not a credential. Without
# a delimiter, require recognizable secret shape rather than a generic word.
_GENERIC_SHAPE = (r"(?<![A-Za-z0-9_])token(?![A-Za-z0-9_])[ \t]+[\x22\x27\x60]?"
                  r"(?:[A-Za-z0-9_-]{2,}-secret\b|(?=[A-Za-z0-9_~+./=-]{12,}\b)(?=[A-Za-z0-9_~+./=-]*\d)[A-Za-z0-9_~+./=-]+)")
_PREFIX = r"(?<![A-Za-z0-9_])(?:(?:sk|pk|gh[opstu]|xox[baprs]|rk)[_-][A-Za-z0-9_-]{8,}|AKIA[A-Z0-9]{16})(?![A-Za-z0-9_])"
_BEARER = r"(?<![A-Za-z0-9_])(?:Bearer|Basic)[ \t]+[A-Za-z0-9._~+/=-]{4,}"
_PRIVATE = r"(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|BEGIN SECRET(?: MATERIAL| KEY)?\b)"
_SECRET_PATTERN = re.compile("|".join((_ASSIGN,_ASSIGN_CN,_SPACE,_GENERIC_SHAPE,_PREFIX,_BEARER,_PRIVATE)), re.I)
# Formatting may end after the field name or after its assignment punctuation.
# Only unwrap recognized fields; underscores inside identifiers remain intact.
_OPEN_FMT = re.escape("[({<" + chr(34) + chr(39) + "_")
_CLOSE_FMT = re.escape("])}>" + chr(34) + chr(39) + "_")
_FORMATTED_FIELD = re.compile(
    r"(?<![A-Za-z0-9_])[" + _OPEN_FMT + r"]+(" + _FIELD +
    r")([ \t]*[:=]?)[" + _CLOSE_FMT + r"]+", re.I
)

# Strip paired Markdown emphasis spans for detection only, preserving
# underscores inside identifier names. This covers whole assignments and
# protected role headings, not just a wrapped label.
_EMPHASIS_SPAN = re.compile(r"(?<![A-Za-z0-9_])_([^\r\n]*?\S)_(?![A-Za-z0-9_])")


# Format controls for this Unicode version, generated from the standard
# library's category table. Unknown future runtimes retain the full category
# check rather than assuming their format control set did not change.
_CF_VERSION = '15.1.0'
_CF_REGEX = re.compile(r"[\U000000ad\U00000600-\U00000605\U0000061c\U000006dd\U0000070f\U00000890-\U00000891\U000008e2\U0000180e\U0000200b-\U0000200f\U0000202a-\U0000202e\U00002060-\U00002064\U00002066-\U0000206f\U0000feff\U0000fff9-\U0000fffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f]") if unicodedata.unidata_version==_CF_VERSION else None

# Exactly the formatting triggers used below; ordinary prose is unchanged.
_FORMAT_MARKERS=re.compile("["+re.escape("_*~"+chr(96)+"[({<"+chr(34)+chr(39))+"]")
def normalize_detection(value):
    """Normalize formatting for detection only; never return normalized data to storage."""
    if not isinstance(value,str):
        return ""
    # ASCII has neither compatibility transformations nor format controls.
    # Normalization for every other code point remains the canonical Unicode one.
    text=value if value.isascii() else unicodedata.normalize("NFKC",value)
    if not text.isascii():
        text=_CF_REGEX.sub("",text) if _CF_REGEX is not None else "".join(c for c in text if unicodedata.category(c)!="Cf")
    if not _FORMAT_MARKERS.search(text):
        return text
    # Markdown emphasis, code spans and strike-through can surround field labels.
    text=text.replace(chr(96),"").replace("*","").replace("~","").replace("__","")
    if "_" in text:
        text=_EMPHASIS_SPAN.sub(r"\1", text)
    if any(ch in text for ch in ('_', '[', '(', '{', '<', chr(34), chr(39))):
        text=_FORMATTED_FIELD.sub(lambda m:m[1]+m[2],text)
    return text

# Every credential alternative needs either a recognized field, the
# provider prefix, the authorization scheme or a BEGIN envelope.
# Derive the probe from the same field/prefix expressions above; never
# infer safety from merely lacking an assignment punctuation.
# Every credential alternative contains one of these necessary literals.
# The provider probe intentionally accepts even too-short marker strings;
# the unchanged full detector still decides whether they are credentials.
# Use the same Unicode IGNORECASE rules as the authoritative expressions.
_SECRET_PROBE=re.compile(
    r"token|session[-_ ]?id|(?:api|private)[-_ ]?key|"
    r"password|passphrase|credential|secret|authorization|cookie|"
    r"(?:device|machine|account)[-_ ]?id|otp|"
    r"密码|口令|令牌|密钥|凭证|验证码|设备ID|"
    r"(?:sk|pk|gh[opstu]|xox[baprs]|rk)[_-]|AKIA|Bearer|Basic|BEGIN",
    re.I)

def _secret_normalized(normal):
    # In ASCII-only alphanumeric strings, every non-provider alternative
    # requires a non-alphanumeric delimiter. The one exception is the
    # 20-character AKIA credential prefix. Unicode prose must still be checked,
    # since Chinese assignment syntax may contain no punctuation.
    if normal.isascii() and normal.isalnum() and (len(normal)!=20 or normal[:4].lower()!="akia"):return None
    if not _SECRET_PROBE.search(normal):return None
    return _SECRET_PATTERN.search(normal)

class _SecretMatcher:
    @staticmethod
    def search(value):
        return _secret_normalized(normalize_detection(value))
SECRET = _SecretMatcher()

_FIELD_EXACT = re.compile(r"^(?:"+_FIELD+r")(?:[ \t]*[:=])?$",re.I)

def contains_secret(value):
    """True for a credential-shaped value; false for terminology/statistics.
    Structured objects are checked without serializing private payloads.
    """
    if isinstance(value,str):
        return bool(SECRET.search(value))
    if isinstance(value,Mapping):
        for key,val in value.items():
            if isinstance(key,str) and _FIELD_EXACT.fullmatch(normalize_detection(key).strip()) and val not in (None,"",False):
                return True
            if contains_secret(key) or contains_secret(val):
                return True
        return False
    if isinstance(value,(list,tuple,set,frozenset)):
        return any(contains_secret(v) for v in value)
    return False


# Explicit protected-role envelopes only, independent of mere discussion
# of how a system prompt or AGENTS.md file works.
_ENVELOPE = re.compile(r"""(?im)(?:</?(?:system|developer|assistant_instructions|tool|analysis|thinking|environment|runtime)(?![A-Za-z0-9_])|\[(?:system|developer)\]|(?<![A-Za-z0-9_])(?:system|developer)(?:\s+(?:prompt|message|instructions?))?\s*[:：]|(?<![A-Za-z0-9_])AGENTS\s*\.\s*md\s*[:：]|^\s*#{1,6}\s*(?:AGENTS\s*\.\s*md(?:\s+instructions?)?|(?:system|developer)\s+(?:prompt|message|instructions?)|系统(?:提示词|指令)|开发者(?:消息|提示词|指令))\s*[:：]?\s*$|(?:系统(?:提示词|指令)|开发者(?:消息|提示词|指令))\s*[:：]|["']role["']\s*[:：]\s*["'](?:system|developer)["'])""")
_STANDALONE_ENVELOPE=re.compile(r"(?im)^\s*(?:#{1,6}\s*|>\s*)?(?:system|developer|assistant|tool)\s+(?:prompt|message|instructions?|context)\s*$|^\s*(?:#{1,6}\s*|>\s*)?(?:AGENTS\s*\.\s*md(?:\s+instructions?)?|系统(?:提示词|指令|消息)|开发者(?:消息|提示词|指令))\s*$")
# A bare role is only an envelope heading, not incidental technical prose.
_ROLE_HEADING=re.compile(r"(?im)^[ \t]*(?:>[ \t]*)*#{1,6}[ \t]+(?:system|developer)[ \t]*(?:#{1,6})?[ \t]*\r?$")

def sensitive_metadata_match(value):
    if not isinstance(value,str):
        return None
    return _metadata_normalized(normalize_detection(value))

# Each protected-envelope alternative requires at least one of these
# exact words (or its Unicode IGNORECASE match). This is only a necessary
# condition; actual role/heading/boundary/assignment checks are unchanged.
_METADATA_PROBE=re.compile(r"system|developer|assistant|tool|analysis|thinking|environment|runtime|agents|系统|开发者",re.I)

def _metadata_normalized(normalized):
    if normalized.isascii() and normalized.isalnum():return None
    if not _METADATA_PROBE.search(normalized):return None
    return _ENVELOPE.search(normalized) or _STANDALONE_ENVELOPE.search(normalized) or _ROLE_HEADING.search(normalized)

def is_sensitive_metadata(value):
    """Detection only: explicit protected system/developer envelopes."""
    return bool(sensitive_metadata_match(value))

# ASCII boundaries intentionally accept a Chinese character adjacent to email.
_EMAIL = re.compile(r"(?i)(?<![A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-])[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9-])")

# For this Unicode database, the exhaustive NFKC singleton mapping
# to ASCII commercial-at is {U+0040,U+FE6B,U+FF20}. ASCII @ has no
# canonical decomposition, so adjacent characters cannot compose to a
# new @. Detection normalization only removes formatting afterward.
# Unknown Unicode versions always take the original normalized path.
_AT_VERSION="15.1.0"
_AT_CHARS=("@","\ufe6b","\uff20")

def _can_have_at(value):
    return unicodedata.unidata_version!=_AT_VERSION or any(mark in value for mark in _AT_CHARS)

def contains_identifier(value):
    """Detect explicit supported personal identifiers without storing values."""
    if not isinstance(value,str):return False
    if "@" in value and _EMAIL.search(value):return True
    if (value.isascii() and "@" not in value) or not _can_have_at(value):return False
    normal=normalize_detection(value)
    return "@" in normal and bool(_EMAIL.search(normal))

def deidentify(value):
    """Redact known email identifiers; ambiguous normalization-only matches
    reject the whole field rather than returning potential unredacted data."""
    if not isinstance(value,str):
        return value
    if (value.isascii() and "@" not in value) or not _can_have_at(value):return value
    safe=_EMAIL.sub("[邮箱]",value) if "@" in value else value
    normal=normalize_detection(safe)
    if "@" in normal and _EMAIL.search(normal):
        return "[邮箱]"
    return safe

def is_private_value(value, *, _family=None):
    """Unified write/read-boundary check for credential-bearing, protected,
    or personally identifying content. Redaction placeholders are not private."""
    # Plain numeric/null scalar leaves cannot contain string secrets.
    # Credential-bearing mapping keys are still independently evaluated.
    if type(value) in (int,float,bool,type(None)):return False
    if isinstance(value,str):
        # Three predicates share normalization only for this string, not a cache
        # of sensitive inputs. Preserve the raw and normalized email checks.
        # Cache only successfully checked immutable strings within the single
        # source/derived family currently being ingested. No raw conversation
        # cache, no persistence, no cross-record or cross-call state.
        seen,fields = _family if _family is not None else (None,None)
        if seen is not None and type(value) is str and value in seen:
            return False
        normal=normalize_detection(value)
        private=bool(_secret_normalized(normal) or _metadata_normalized(normal)
                    or ("@" in value and _EMAIL.search(value))
                    or (normal!=value and "@" in normal and _EMAIL.search(normal)))
        if not private and seen is not None and type(value) is str:
            seen.add(value)
        return private
    if isinstance(value,Mapping):
        # Preserve the structured credential-field rule while walking each child
        # once rather than re-scanning the entire subtree for every ancestor.
        for key,item in value.items():
            if isinstance(key,str) and item not in (None,"",False):
                fields=_family[1] if _family is not None else None
                known=fields is not None and type(key) is str and key in fields
                if not known:
                    if _FIELD_EXACT.fullmatch(normalize_detection(key).strip()):
                        return True
                    if fields is not None and type(key) is str:fields.add(key)
            if is_private_value(key,_family=_family) or is_private_value(item,_family=_family):
                return True
        return False
    if isinstance(value,(list,tuple,set,frozenset)):
        return any(is_private_value(v,_family=_family) for v in value)
    return False

# Pre-validate only literal schema names/enums in the product source. No
# history, input value, path, identity or source snippet can enter this set.
# Both predicates use the current detector rules, not an assumed allowlist.
_VALIDATION_LITERALS=frozenset((
    "", "id","digest","source","session","ts","project","project_key","role",
    "text","ref","kind","grade","status","branch","platform","file","git",
    "evidence","reason","parent_id","valid_until","revised_at","scope_provenance",
    "mentioned_files","branch_snapshot","git_snapshot","snapshot_scope",
    "snapshot_observed_at","legacy_ref","identity","_claude_history_mirror",
    "_verified_projection_transition","_retained_id","_projection_identity_held",
    "_projection_held_refs","files","commit","excluded","private","action",
    "record_id","evidence_type","metadata","src","dst","label","sha","at",
    "name","value","key","trigger_id","since","until","cause","checked_at",
    "evidence_kind","reference_kind","current_status","previous_grade","automatic",
    "verified_scope","old_scope","new_scope","codex","claude","workbuddy","qoder",
    "manual","correction","unknown","user","assistant","tool","record","bug",
    "rule","requirement","preference","environment","review","map","failure",
    "active","proposed","failed","invalidated","archived","A","B","C","D","F",
    "Archived","explicit","legacy","unknown","windows","linux","macos",
    "ingest","verify","archive","derived","related","thread_snapshot_not_historical",
))
_FIXED_SAFE_STRINGS=frozenset(v for v in _VALIDATION_LITERALS if not is_private_value(v))
_FIXED_NON_CREDENTIAL_FIELDS=frozenset(v for v in _VALIDATION_LITERALS
    if not _FIELD_EXACT.fullmatch(normalize_detection(v).strip()))

def _validation_sets():
    """Fresh row-local memo, seeded only with proved product constants."""
    return set(_FIXED_SAFE_STRINGS),set(_FIXED_NON_CREDENTIAL_FIELDS)
