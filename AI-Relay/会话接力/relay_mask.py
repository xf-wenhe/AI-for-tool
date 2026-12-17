"""Shared display redaction; never load conversation history in the review app."""
import re


def mask(s):
    s = re.sub(r'(?i)\b(?:https?|wss?)://\S+', '[链接已隐藏]', s)
    s = re.sub(r'(?i)\b(?:bearer\s+|(?:[\w-]*(?:token|secret|password|api[_-]?key)|authorization|cookie)["\x27]?\s*[:=]\s*["\x27]?)[^\s,;]+', '[敏感字段已隐藏]', s)
    s = re.sub(r'[\w.+-]+@[\w.-]+\.[a-zA-Z]+|(?<!\d)1[3-9]\d{9}(?!\d)|[A-Za-z0-9+_=-]{40,}', '[已隐藏]', s)
    return s
