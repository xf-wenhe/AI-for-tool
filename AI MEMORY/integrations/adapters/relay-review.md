# AI Relay / Review adapter

This is an optional local integration contract, not a patch to an existing project.

## Before review

For each explicitly selected project, ask permission before introducing prior summaries
into the reviewing client/model. Invoke these local requests only when relevant:

    {"method":"context","params":{"project":"example","max_tokens":1000}}
    {"method":"rules","params":{"project":"example","limit":5}}
    {"method":"failures","params":{"project":"example","query":"current change","limit":5}}

Feed only the returned relevant summary, with status and provenance, into the
review context. When context is stale or unverified, say so. Do not upload the
SQLite database, raw logs, or original conversations.

## After review

Keep review decisions separate from memory verification. A concrete failed or
successful experiment may be proposed as a local candidate with sanitized summary:

    {"method":"propose","params":{"project":"example","type":"bug","title":"Example regression","content":"Synthetic example: a directed test failed before and passed after the change; physical device test remains pending.","source":"local:review:test-example"}}

Verification and outdated actions require an explicit user-approved decision.
No automatic "verified" result simply because the reviewer agreed.

## Resume a different session

Query recent (limit 5), then context (max_tokens 1000). Report next steps,
unresolved blockers, evidence and untested areas. Re-check source revision and
permissions before carrying out any prior action.

The machine-callable entrypoint is the same RPC CLI. Spawn one persistent process
when doing repeated queries; each single JSON request produces one JSON response.
The CLI's default database follows DEVMEMORY_DB; for review validation explicitly
pass a separate temporary database path. No external API is needed.