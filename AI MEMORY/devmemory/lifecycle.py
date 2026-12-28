"""Flag possible conflicting or expired experience; never supersede merely by date."""
import re,time
from collections import defaultdict, deque, OrderedDict
def _terms(s):
    stems=set(re.findall(r"[A-Za-z][A-Za-z0-9_]{2,}",s.lower()))
    for t in re.findall(r"[\u3400-\u9fff]{2,}",s):stems.update(t[i:i+2] for i in range(len(t)-1))
    return stems-{"需要","不需","不要","应该","必须","禁止","允许","页面","改为","保持","如果","默认","目前","设计","使用","只在","should","always","must","never","only"}
def check(rows,now=None,target_id=None):
    now=time.time() if now is None else now
    conflict=[];stale=[];evolution=[];post=defaultdict(lambda:deque(maxlen=60));total=0
    # If detail is an ordinary record (not in the lifecycle subset), there
    # cannot be a focused stale entry or candidate link to it. Count all rows
    # without evaluating unrelated comparisons, preserving the exact result.
    if target_id is not None and isinstance(rows,(list,tuple)) and not any(
            str(r["id"])==str(target_id) for r in rows):
        return {"conflicts":[],"stale":[],"evolution":[],
                "counts":{"conflicts":0,"stale":0,"evolution":0},
                "records_examined":len(rows),
                "method":"项目内词项和否定方向生成待核对提示；不会自动提升可信度或归档。"}
    # Request-local bounded pair cache; identical vocabulary sets have
    # identical scores irrespective of source identity/negation disposition.
    # Service rows have unique SQL primary keys. Keep the historical
    # last-value/first-position dictionary semantics for any direct caller
    # providing duplicate IDs or an iterator whose uniqueness is unknown.
    unique_ids=isinstance(rows,(list,tuple)) and len({r["id"] for r in rows})==len(rows)
    score_cache=OrderedDict()
    def similarity(a,b):
        key=(a,b)
        if key in score_cache:
            score=score_cache[key]
            score_cache.move_to_end(key)
            return score
        inter=len(a&b)
        score=0
        if inter>=3:
            overlap=inter/max(1,min(len(a),len(b)))
            jac=inter/max(1,len(a)+len(b)-inter)
            if overlap>=.46 and jac>=.15:score=.6*jac+.4*overlap
        score_cache[key]=score
        if len(score_cache)>4096:score_cache.popitem(last=False)
        return score
    for r in rows:
        total+=1;i=r["id"];txt=r["text"]; project=r["project"];kind=r["kind"]
        if r["status"] in ("invalidated","archived","failed") or r["grade"] in ("Archived","F") or r.get("suppressed"):continue
        focus=target_id is None or str(target_id)==str(i)
        if focus and ((kind=="environment" and now-r["ts"]>60*86400) or (kind in ("rule","requirement") and re.search("旧版|不再适用|已经废弃|已弃用|deprecated|superseded",txt,re.I))):
            stale.append({"id":i,"reason":"超过环境复核周期" if kind=="environment" else "来源提到旧版或弃用，需人确认","state":"needs_review"})
        if kind not in ("rule","requirement","preference"):continue
        raw_terms=_terms(txt);terms=frozenset(raw_terms);polarity=bool(re.search("不要|禁止|不能|不允许|关闭|禁用|不再|去掉|隐藏|取消|should not|must not|disable|never|forbid",txt,re.I))
        keys=[(project,term) for term in raw_terms]
        if unique_ids:
            # Original matches dictionary preserved first insertion order;
            # identical records encountered from multiple terms cannot change
            # rank. Stream in precisely that order instead of retaining them.
            previous=(other for key in keys for other in post[key]
                      if i!=other[0] and r["ref"]!=other[4])
        else:
            matches={}
            for key in keys:
                for other in post[key]:
                    if i!=other[0] and r["ref"]!=other[4]:matches[other[0]]=other
            previous=matches.values()
        best=(0,None);seen_terms=set()
        for j,old,ot,neg,ref in previous:
            if r["ts"]<=ot or old in seen_terms:continue
            # The legacy ranking retains the first row on a score tie. Once a
            # valid previous row with identical terms was considered, later
            # rows with that exact term set cannot win.
            seen_terms.add(old)
            score=similarity(terms,old)
            if score>best[0]:best=(score,(j,neg))
        if best[1]:
            j,neg=best[1];relevant=focus or str(target_id)==str(j)
            if relevant:
                reason="同一项目主题相似且要求方向相反，未经确认不替换历史"
                if neg!=polarity:conflict.append({"id":i,"other_id":j,"reason":reason,"state":"candidate"})
                evolution.append({"id":i,"previous_id":j,"relationship":"可能有冲突" if neg!=polarity else "相关后续需求","state":"candidate"})
        obj=(i,terms,r["ts"],polarity,r["ref"])
        for key in keys:post[key].append(obj)
    return {"conflicts":conflict[-150:][::-1],"stale":stale[-150:][::-1],"evolution":evolution[-150:][::-1],"counts":{"conflicts":len(conflict),"stale":len(stale),"evolution":len(evolution)},"records_examined":total,"method":"项目内词项和否定方向生成待核对提示；不会自动提升可信度或归档。"}

