"""Read-only, deterministic DevMemory insights; no live account or transcript access.

Input:
    records: sanitized mappings with id, project, kind, title/text, source,
    session, ref, ts, grade, status; optional links/requirement_ids,
    evidence (mapping or list). An evidence entry is a separately recorded
    observation {kind: test|verification|build|review, result: pass|fail,
    ref or artifact, source, session}; a grade of A/B and explicit observation
    are required for passing evidence. Explicit tests_passed facts with evidence
    and verified B history with recorded code_changed/tests_passed flags are
    supported (recorded attestation, not independent rerun). Free text and grade
    alone never qualify.
    feedback: {record_id/item_id, result/verdict: hit|miss|false_positive|
    false_negative, session/source/ref} or {positive: bool}. Counts describe
    only labeled events; full retrieval precision/recall remain unmeasured.
    snapshots: {project, platform, result, environment, id/source/ref/session,
    grade, evidence}; successful builds require structured build evidence.

Output: eight JSON-serializable categories. Evidence links are sanitized input
references, not independently authenticated by this library. Candidate matches
are heuristics, not evidence or root-cause claims. Unknown remains unknown.
"""
from collections import Counter, defaultdict, OrderedDict
from collections.abc import Mapping
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import platform
import re
import subprocess
import sys

_ACTIVE_EXCLUSIONS = {"archived", "deleted", "superseded", "retracted", "inactive", "invalidated"}
_RESOLVED = {"resolved", "closed", "complete", "completed", "fixed", "verified", "done"}
_PASS = {"pass", "passed", "success", "successful"}
_FAIL = {"fail", "failed", "failure"}
_LOCK_NAMES = ("Cargo.lock", "package-lock.json", "pnpm-lock.yaml", "yarn.lock",
               "pubspec.lock", "poetry.lock", "uv.lock", "Pipfile.lock",
               "go.sum", "Gemfile.lock", "composer.lock", "requirements.txt")
_STOP = {"the", "and", "for", "with", "from", "this", "that", "test", "fix", "bug"}


def _str(x):
    return x.strip() if isinstance(x, str) else ""


def _low(x):
    return _str(x).lower()


def _dicts(items):
    if isinstance(items, str):
        try:
            items = json.loads(items)
        except (ValueError, TypeError):
            return []
    if isinstance(items, Mapping):
        items = [items]
    try:
        return [dict(x) for x in (items or ()) if isinstance(x, Mapping)]
    except TypeError:
        return []


def _identifier(value):
    return str(value) if isinstance(value, int) and not isinstance(value, bool) else _str(value)


def _id(row):
    return _identifier(row.get("id") or row.get("record_id") or row.get("item_id"))


def _origin(row):
    result = {k: _str(row.get(k)) for k in ("project", "source", "session", "ref")
              if _str(row.get(k))}
    if _id(row):
        result["id"] = _id(row)
    return result


def _active(row):
    return (_low(row.get("status")) not in _ACTIVE_EXCLUSIONS
            and _low(row.get("grade")) not in _ACTIVE_EXCLUSIONS)


def _tokens(text):
    text = _low(text)
    terms = set(re.findall(r"[a-z0-9_]{2,}", text)) - _STOP
    for chunk in re.findall(r"[\u3400-\u9fff]+", text):
        terms.update(chunk[i:i + 2] for i in range(len(chunk) - 1))
        if len(chunk) == 1:
            terms.add(chunk)
    return terms


def _label(row):
    return _str(row.get("title")) or _str(row.get("text"))[:160]


def _signature(row):
    # Exact normalized title is conservative; no fuzzy identity inference.
    return " ".join(re.findall(r"[\w]+", _low(_label(row))))


def _similar(a, b):
    x, y = _tokens(_label(a)), _tokens(_label(b))
    return len(x & y) / len(x | y) if x and y else 0.0


def _fact_observations(row):
    """Translate explicit independent fact rows; never parse free-form claims."""
    for fact in _dicts(row.get("facts")):
        value = _low(fact.get("value"))
        if _low(fact.get("name")) != "tests_passed" or value not in {"yes", "no"}:
            continue
        ref = _str(fact.get("evidence") or fact.get("ref"))
        if ref:
            yield {"kind": "test", "result": "pass" if value == "yes" else "fail",
                   "ref": ref, "basis": "recorded_test_fact"}


def _verification_observations(row):
    """Use only the latest verified B event, with its persisted explicit flags.

    Legacy B history without flags must not be upgraded retroactively; a text
    claim in the record or an evidence description alone is insufficient.
    """
    grade = _low(row.get("grade"))
    if grade != "b":
        return
    events = [h for h in _dicts(row.get("history")) if _low(h.get("action")) == "verify"]
    direct = _dicts(row.get("verification"))
    if events:
        event = events[-1]
    elif direct:
        event = direct[-1]
    else:
        return
    if _low(event.get("grade")) != grade:
        return
    details = {**event}
    for key in ("metadata", "verification"):
        for extra in _dicts(event.get(key)):
            details.update(extra)
    if details.get("code_changed") is not True or details.get("tests_passed") is not True:
        return
    ref = _str(event.get("evidence") or event.get("ref"))
    if ref and ref == _str(row.get("evidence")):
        yield {"kind": "test", "result": "pass", "ref": ref,
               "basis": "verified_b_attestation"}


def _evidence(row, kinds=None):
    grade = _low(row.get("grade"))
    if grade not in {"a", "b", "f", "verified", "evidence"}:
        return []
    result = []
    seen = set()
    entries = _dicts(row.get("evidence")) + list(_fact_observations(row)) + list(_verification_observations(row))
    for ev in entries:
        kind = _low(ev.get("kind") or ev.get("type"))
        outcome = _low(ev.get("result") or ev.get("status"))
        # A structured result, explicit artifact/reference, and origin are all
        # mandatory. Do not interpret a sentence such as "all tests passed".
        ref = _str(ev.get("ref") or ev.get("artifact"))
        source = _str(ev.get("source") or row.get("source"))
        session = _str(ev.get("session") or row.get("session"))
        if (kind not in (kinds or {"test", "verification", "build", "review"})
                or outcome not in _PASS | _FAIL or not ref or not (source or session)):
            continue
        if grade == "f" and outcome in _PASS:
            continue
        outcome = "pass" if outcome in _PASS else "fail"
        key = (kind, outcome, ref)
        if key in seen:
            continue
        seen.add(key)
        result.append({"kind": kind, "result": outcome, "ref": ref, "source": source,
                       "session": session, "record_id": _id(row),
                       "basis": _str(ev.get("basis")) or "structured_observation"})
    return result


def _links(row):
    output = set()
    for field in ("links", "requirement_ids", "requirement_id", "related_ids"):
        values = row.get(field, ())
        if isinstance(values, (str, int, Mapping)):
            values = (values,)
        if not isinstance(values, (list, tuple, set)):
            continue
        for value in values:
            if isinstance(value, Mapping):
                value = value.get("id") or value.get("record_id")
            if _identifier(value):
                output.add(_identifier(value))
    return output


def _group(rows, kinds):
    grouped = defaultdict(list)
    for r in rows:
        key = (_str(r.get("project")), _signature(r))
        if _low(r.get("kind")) in kinds and key[0] and key[1] and _str(r.get("session")):
            grouped[key].append(r)
    groups = []
    for (project, key), members in sorted(grouped.items()):
        sessions = sorted({_str(m.get("session")) for m in members})
        if len(sessions) < 2:
            continue
        groups.append({"project": project, "signature": key, "session_count": len(sessions),
                       "record_count": len(members), "sessions": sessions,
                       "records": [_origin(m) for m in members]})
    return groups


def _clean_environment(value):
    """Only preserve environment fields captured by this module; no paths."""
    if not isinstance(value, Mapping):
        return {}
    result = {}
    for key in ("platform", "architecture", "python", "git", "commit", "branch"):
        val = _str(value.get(key))
        if val and len(val) <= 160 and not re.search(r"[:\\]|(^|/)\.\.(/|$)|^/", val):
            result[key] = val
    locks = value.get("locks")
    if isinstance(locks, Mapping):
        result["locks"] = {name: digest for name, digest in locks.items()
                           if name in _LOCK_NAMES and isinstance(digest, str)
                           and re.fullmatch(r"[a-f0-9]{64}", digest)}
    return result


def _environment_comparisons(snapshots):
    groups = defaultdict(list)
    unverified = 0
    for s in _dicts(snapshots):
        if not _active(s):
            continue
        env = _clean_environment(s.get("environment") or s)
        project = _str(s.get("project"))
        system = _str(s.get("platform") or env.get("platform"))
        if not project or not system or not env or not any(e["result"] == "pass" for e in _evidence(s, {"build"})):
            unverified += 1
            continue
        groups[(project, system)].append((s, env))
    result = []
    for (project, system), values in sorted(groups.items()):
        values.sort(key=lambda pair: (str(pair[0].get("ts") or pair[0].get("at") or ""), _id(pair[0])))
        for (old, a), (new, b) in zip(values, values[1:]):
            changes = {}
            for key in sorted(set(a) | set(b)):
                if a.get(key) != b.get(key):
                    changes[key] = {"before": a.get(key), "after": b.get(key)}
            result.append({"project": project, "platform": system, "before": _origin(old),
                           "after": _origin(new), "changes": changes,
                           "interpretation": "observed difference, not proven causal"})
    return {"comparisons": result, "successful_snapshots": sum(map(len, groups.values())),
            "unverified_snapshots": unverified}


def _feedback(feedback):
    counts = Counter()
    origins = defaultdict(list)
    for row in _dicts(feedback):
        result = _low(row.get("result") or row.get("outcome") or row.get("label") or row.get("verdict"))
        if not result and isinstance(row.get("positive"), bool):
            result = "hit" if row["positive"] else "false_positive"
        aliases = {"positive": "hit", "relevant": "hit", "useful": "hit", "negative": "false_positive",
                   "irrelevant": "false_positive", "wrong": "false_positive",
                   "miss": "false_negative", "missing": "false_negative"}
        result = aliases.get(result, result)
        if result not in {"hit", "false_positive", "false_negative"}:
            result = "unlabeled"
        counts[result] += 1
        # Feedback log id is an event id, not necessarily a retrieved record id.
        record_id = _identifier(row.get("record_id") or row.get("item_id"))
        if not record_id and "item_id" not in row and "verdict" not in row:
            record_id = _id(row) if result != "false_negative" else ""
        origins[result].append({**_origin(row), "record_id": record_id,
                                "event_id": _identifier(row.get("id"))})
    hits, fp, fn = (counts[k] for k in ("hit", "false_positive", "false_negative"))
    return {"hits": hits, "false_positives": fp, "false_negatives": fn,
            "positive": hits, "negative": fp + fn, "unlabeled": counts["unlabeled"],
            "precision_labeled": hits / (hits + fp) if hits and fp else None,
            "recall_labeled": hits / (hits + fn) if hits and fn else None,
            "precision": None, "recall": None,
            "measurement_scope": "explicit_labels_only",
            "state": "labeled_feedback_only" if hits + fp + fn else "unmeasured",
            "events": dict(origins), "time_saved": None}


def _coverage_index(rows):
    """Index only exact project matches; postings and link indexes retain order.

    A Jaccard score of >= 0.4 requires shared tokens. Counting intersections
    from postings is equivalent to the previous all-pairs set intersection,
    without re-tokenizing each record for each requirement.
    """
    projects = {r.get("project") for r in rows
                if _low(r.get("kind")) == "requirement" and _str(r.get("project"))}
    tokens = {}
    postings = defaultdict(list)
    ids = defaultdict(list)
    incoming = defaultdict(list)
    links = {}; terms_by_row = {}
    for i, r in enumerate(rows):
        project = r.get("project")
        if not _str(project) or project not in projects:
            continue
        term_set = frozenset(_tokens(_label(r)))
        terms_by_row[i] = term_set
        tokens[i] = len(term_set)
        for token in term_set:
            postings[(project, token)].append(i)
        rid = _id(r)
        if rid:
            ids[(project, rid)].append(i)
        links[i] = _links(r)
        for target in links[i]:
            incoming[(project, target)].append(i)
    # Request-local cache; no content or state survives an API call.
    return tokens, postings, ids, incoming, links, terms_by_row, OrderedDict()


def _coverage_sets(i, row, index):
    """Exact old link/Jaccard sets without materializing a coverage cross product."""
    lengths, postings, ids, incoming, links, terms_by_row, cache = index
    linked = {i}
    similarity = set()
    project = row.get("project")
    if i in lengths:
        rid = _id(row)
        if rid:
            linked.update(incoming.get((project, rid), ()))
        for target in links[i]:
            linked.update(ids.get((project, target), ()))
        terms=terms_by_row[i]
        key=(project,terms)
        if key in cache:
            similarity=cache[key]
            cache.move_to_end(key)
        else:
            count=Counter()
            for token in terms:
                count.update(postings[(project,token)])
            length=lengths[i]
            similarity={j for j,shared in count.items()
                        if 5*shared >= 2*(length+lengths[j]-shared)}
            # Bound both the number of term signatures and the cumulative
            # postings kept; dense, repeated requirements share exact results.
            if len(similarity)<=100000:
                cache[key]=similarity
                cache.move_to_end(key)
                while len(cache)>64 or sum(map(len,cache.values()))>200000:
                    cache.popitem(last=False)
    return linked,similarity


def _coverage_matches(i,row,index):
    """Full legacy result in the identical original record order."""
    linked,similarity=_coverage_sets(i,row,index)
    return [(j,j in linked) for j in sorted(linked|similarity)]


def _coverage_view(i,row,index,origins,observations,full=False):
    """Compute state and counts exactly; enumerate all candidates only on request."""
    linked, similarity = _coverage_sets(i,row,index)
    verification=[];failures=[];linked_candidates=set()
    for j in sorted(linked):
        matching=[ev for ev in observations[j] if ev["kind"] in {"test","verification"}]
        if i!=j and not matching:
            linked_candidates.add(j)
        for ev in matching:
            (verification if ev["result"]=="pass" else failures).append(ev)
    total_candidates=len(similarity)-sum(j in similarity for j in linked)+len(linked_candidates)
    state=("conflicting_evidence" if verification and failures else
           "verified" if verification else "failed" if failures else
           "candidate" if total_candidates else "unverified")
    result={"requirement":origins[i],"label":_label(row),"state":state}
    if full:
        result.update(candidates=[origins[j] for j in sorted((similarity-linked)|linked_candidates)],
                      verification=verification,failures=failures)
    else:
        result["_detail_fields"]={"candidates":total_candidates,
                                  "verification":len(verification),"failures":len(failures)}
    return result


def _entry_key(section,row):
    # Stable selection: page indices may shift after a local sync/mutation.
    # A different entry is never substituted for the clicked item.
    if section=="coverage":
        base=row.get("requirement",{})
    elif section in {"repeated_bugs","repeated_work","skill_candidates"}:
        base=[row.get("project"),row.get("signature")]
    else:
        base=row
    return hashlib.sha256(json.dumps(base,sort_keys=True,ensure_ascii=False,
                                    separators=(",",":")).encode()).hexdigest()


def _compact_row(section,row):
    result={}
    fields=dict(row.get("_detail_fields",{}))
    for name,value in row.items():
        if name=="_detail_fields":continue
        if isinstance(value,list):
            fields[name]=len(value)
        else:result[name]=value
    result["_entry_key"]=_entry_key(section,row)
    if fields:result["_detail_fields"]=fields
    return result


def _view_result(result,view,coverage_lookup):
    """Optional bounded, lossless navigation contract. Default API remains full."""
    sections={
        "repeated_bugs":(result["repeated_bugs"],{}),
        "risks":(result["risks"],{}),
        "coverage":(result["coverage"]["items"],{k:v for k,v in result["coverage"].items() if k!="items"}),
        "environments":(result["environments"]["comparisons"],{k:v for k,v in result["environments"].items() if k!="comparisons"}),
        "regressions":(result["regressions"],{}),
        "repeated_work":(result["repeated_work"]["groups"],{k:v for k,v in result["repeated_work"].items() if k!="groups"}),
        "skill_candidates":(result["skill_candidates"],{}),
        "feedback":([{"verdict":kind,**event} for kind,events in result["feedback"]["events"].items() for event in events],
                    {k:v for k,v in result["feedback"].items() if k!="events"})
    }
    mode=view.get("mode")
    offset=max(0,int(view.get("offset",0)))
    limit=max(1,min(100,int(view.get("limit",20))))
    def page(name,start,size):
        rows,summary=sections[name]
        return {"section":name,"total":len(rows),"offset":start,"limit":size,
                "summary":summary,"items":[_compact_row(name,r) for r in rows[start:start+size]]}
    if mode=="dashboard":
        return {"view":"dashboard","sections":{name:page(name,0,min(limit,3)) for name in sections}}
    name=view.get("section")
    if mode!="page" or name not in sections:raise ValueError("invalid insights view")
    parent=view.get("parent");field=view.get("field")
    if parent is None and field is None:return page(name,offset,limit)
    if not isinstance(parent,str) or not isinstance(field,str):raise ValueError("invalid insights detail view")
    found=next((r for r in sections[name][0] if _entry_key(name,r)==parent),None)
    if found is None:raise ValueError("insights entry changed; refresh the page")
    if name=="coverage":
        found=coverage_lookup(parent)
    values=found.get(field)
    if not isinstance(values,list):raise ValueError("invalid insights detail field")
    return {"section":name,"field":field,"parent":parent,"total":len(values),
            "offset":offset,"limit":limit,"items":values[offset:offset+limit]}


def analyze(records, feedback=(), snapshots=(), *, view=None):
    rows = [r for r in _dicts(records) if _active(r)]
    revision=None
    if view is not None:
        # Hash every input used by this calculation, in its result-relevant order,
        # not SQLite connection-local data_version. Nothing is persisted.
        feedback=list(feedback); snapshots=list(snapshots)
        h=hashlib.sha256()
        for group in (rows,feedback,snapshots):
            h.update(b"\x1e")
            for row in group:
                h.update(json.dumps(row,sort_keys=True,ensure_ascii=False,
                                    separators=(",",":"),default=str).encode("utf-8"))
                h.update(b"\x1f")
        revision=h.hexdigest()
        expected=view.get("expected_revision")
        if expected is not None and expected!=revision:
            raise ValueError("insights_revision_changed")
    # De-duplicate repeated input IDs without silently merging distinct projects.
    unique = {}
    missing = []
    for r in rows:
        key = (_str(r.get("project")), _id(r))
        if key[1]:
            unique.setdefault(key, r)
        else:
            missing.append(r)
    rows = list(unique.values()) + missing
    bugs = _group(rows, {"bug", "failure"})
    work = _group(rows, {"bug", "failure", "review", "requirement", "map"})
    risks, coverage, regressions = [], [], []
    coverage_index = _coverage_index(rows)
    origins = [_origin(r) for r in rows]
    observations = [_evidence(r) for r in rows]
    coverage_positions={}
    for i, row in enumerate(rows):
        kind, grade, status = (_low(row.get(k)) for k in ("kind", "grade", "status"))
        origin = origins[i]
        evidence = observations[i]
        failed = any(e["result"] == "fail" for e in evidence)
        if (failed or grade == "f" or
                (kind in {"bug", "failure", "review"} and status not in _RESOLVED)):
            risks.append({"record": origin, "label": _label(row),
                          "reason": "recorded_failure" if failed else
                          "grade_f" if grade == "f" else "unresolved_issue",
                          "evidence": evidence})
        if kind in {"bug", "failure"} or failed:
            regressions.append({"record": origin, "label": _label(row),
                                "recommendation": "reproduce and add targeted regression test",
                                "evidence": evidence})
        if kind != "requirement":
            continue
        if view is None:
            coverage.append(_coverage_view(i,row,coverage_index,origins,observations,full=True))
        else:
            entry=_coverage_view(i,row,coverage_index,origins,observations)
            if view.get("section")=="coverage" and view.get("parent") is not None:
                coverage_positions[_entry_key("coverage",entry)]=i
            coverage.append(entry)
    result={"repeated_bugs": bugs, "risks": risks,
            "coverage": {"total": len(coverage), "items": coverage,
                         "counts": dict(Counter(c["state"] for c in coverage))},
            "environments": _environment_comparisons(snapshots), "regressions": regressions,
            "repeated_work": {"groups": work, "group_count": len(work),
                              "extra_cross_session_occurrences": sum(g["session_count"] - 1 for g in work),
                              "time_saved": None},
            "skill_candidates": [{**g, "state": "candidate",
                                  "recommendation": "review repeat workflow for a reusable skill"}
                                 for g in work],
            "feedback": _feedback(feedback)}
    def coverage_lookup(key):
        i=coverage_positions[key]
        return _coverage_view(i,rows[i],coverage_index,origins,observations,full=True)
    return result if view is None else {**_view_result(result,view,coverage_lookup),"revision":revision}


def _git(repo, *args):
    # No shell, hooks, external diff, pager, remote calls or arbitrary git
    # arguments. Git reads repository metadata only; errors omit personal paths.
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update({"GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0",
                "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
                "GIT_PAGER": "cat"})
    try:
        res = subprocess.run(["git", "--no-pager", "-C", str(repo), *args],
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, env=env, timeout=10,
                             check=False, encoding="utf-8", errors="replace")
        return res.stdout.strip() if res.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def _root(path):
    try:
        repo = Path(path).resolve(strict=True)
        return repo if repo.is_dir() else None
    except (OSError, TypeError, ValueError):
        return None


def _hash_file(path):
    # Fixed root-level files only. Do not traverse symlinks or read huge blobs.
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 64 * 1024 * 1024:
            return None
        digest = hashlib.sha256()
        with path.open("rb") as obj:
            for block in iter(lambda: obj.read(65536), b""):
                digest.update(block)
        return digest.hexdigest()
    except OSError:
        return None


def capture_environment(path):
    """Capture platform/Python/Git, current commit/branch and known lock hashes.

    No absolute paths, identity, config, remotes, credentials, or file contents
    are emitted. The supplied directory is the only observed filesystem root.
    """
    repo = _root(path)
    if repo is None:
        return {"state": "unavailable", "locks": {}}
    result = {"platform": platform.system(), "architecture": platform.machine(),
              "python": platform.python_version(), "locks": {}}
    for name in _LOCK_NAMES:
        value = _hash_file(repo / name)
        if value:
            result["locks"][name] = value
    for key, args in (("git", ("--version",)), ("commit", ("rev-parse", "--verify", "HEAD")),
                      ("branch", ("symbolic-ref", "--short", "-q", "HEAD"))):
        value = _git(repo, *args)
        if value:
            result[key] = value
    return _clean_environment(result)


def _safe_file(value):
    if not isinstance(value, str) or not value or len(value) > 512 or "\\" in value or ":" in value or "\x00" in value:
        return False
    p = PurePosixPath(value)
    return not p.is_absolute() and all(part not in {"..", "."} for part in p.parts)


def inspect_git(path, ref_or_files):
    """Link a project commit or last commit touching explicit relative files.

    ref_or_files: a simple local ref/hash (str) OR sequence of repository-relative
    POSIX file paths. Returns commit hashes and dates only, never author/message,
    diffs or file content. A filename passed as str is treated as a ref.
    """
    repo = _root(path)
    if repo is None:
        return {"state": "unavailable", "commits": []}
    if isinstance(ref_or_files, str):
        ref = ref_or_files
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_./-]{0,199}", ref) or ".." in ref:
            return {"state": "invalid_ref", "commits": []}
        commit = _git(repo, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}")
        if not commit:
            return {"state": "not_found", "commits": []}
        raw = _git(repo, "show", "-s", "--format=%H%x09%ct", "--no-show-signature", commit, "--")
        records = [(None, raw)]
    elif isinstance(ref_or_files, (tuple, list)) and len(ref_or_files) <= 100:
        if not all(_safe_file(f) for f in ref_or_files):
            return {"state": "invalid_path", "commits": []}
        records = [(f, _git(repo, "--literal-pathspecs", "log", "-1", "--format=%H%x09%ct",
                            "--no-show-signature", "HEAD", "--", f)) for f in ref_or_files]
    else:
        return {"state": "invalid_input", "commits": []}
    commits = []
    for file, value in records:
        if not value:
            continue
        match = re.fullmatch(r"([a-f0-9]{40,64})\t(\d+)", value)
        if match:
            item = {"commit": match[1], "commit_timestamp": int(match[2])}
            if file:
                item["file"] = file
            commits.append(item)
    return {"state": "found" if commits else "not_found", "commits": commits}




