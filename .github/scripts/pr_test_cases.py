#!/usr/bin/env python3
"""Post the generated test cases on a PR and gate the PR on them being ticked.

One bot comment per PR carries the test cases as a task list. The commit
status ``Test cases`` on the PR head mirrors that comment: pending until every
box is ticked AND the author has posted a screenshot or video of the passing
result on the PR (a comment, or the description), success once both hold. Making that status required on
``main`` is what blocks the merge.

Subcommands (all read their inputs from the environment):

  post   Render /tmp/test_cases.json into the comment (create once; keep an
         existing comment unless REGENERATE=true), then update the status.
  gate   Recompute the status from the comment and the PR description. Runs
         when a box is ticked, when the description is edited, and when a new
         commit is pushed (statuses are per commit).
  waive  Mark the gate as waived by ACTOR with REASON (hotfixes, Dependabot).
  remind On a review request, post (or update) the one readiness comment: a
         list of every check with its result (test cases and screenshot,
         linked issue, tests changed with the code, Claude's High comments
         resolved, no conflicts). gate keeps it current afterwards.

Trust boundary: like submit_review.py, this is the trusted step. The model
only writes JSON; every Markdown line, including each ``- [ ]`` box, is built
here from sanitized fields, so generated text can neither pre-tick a box nor
inject the waiver marker.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys

CASES_PATH = "/tmp/test_cases.json"
MARKER = "<!-- pr-test-cases -->"
WAIVED_MARKER = "<!-- pr-test-cases:waived -->"
# The one readiness comment: edited in place, never duplicated or deleted, so
# repeated checks do not pile up comments and a passing PR shows all green.
READINESS_MARKER = "<!-- pr-readiness -->"
CONTEXT = "Test cases"
BOT_LOGIN = "github-actions[bot]"
MAX_CASES = 10
MAX_FIELD = 400

BOX = re.compile(r"^- \[([ xX])\] ", re.M)
CASE_ONE = re.compile(r"^- \[[ xX]\] \*\*1\. ", re.M)
# An uploaded image or video in the PR description: Markdown/HTML embeds,
# GitHub attachment URLs (videos are pasted as a bare URL), or a Loom link.
EVIDENCE = re.compile(
    r"!\[[^\]]*\]\(\S+\)|<img\s|<video\s"
    r"|https://github\.com/user-attachments/assets/"
    r"|https://(?:private-)?user-images\.githubusercontent\.com/"
    r"|https://(?:www\.)?loom\.com/share/",
    re.I,
)
COMMENT = re.compile(r"<!--.*?-->", re.S)


def has_evidence(description: str | None) -> bool:
    """True when the text carries a screenshot or video."""
    return bool(EVIDENCE.search(COMMENT.sub("", description or "")))


def gh(args: list[str], payload: dict | None = None) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            ["gh", "api", *args, *(["--input", "-"] if payload is not None else [])],
            input=json.dumps(payload) if payload is not None else None,
            capture_output=True, text=True,
        )
    except OSError as exc:
        return 1, f"could not invoke gh: {exc}"
    return proc.returncode, (proc.stdout if proc.returncode == 0 else proc.stdout + proc.stderr).strip()


def clean(value: object) -> str:
    """One line of plain text that cannot open a comment, a box, or a mention."""
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    text = text.replace("<!--", "&lt;!--").replace("@", "@​")
    return text[:MAX_FIELD]


def render(data: dict, author: str) -> str:
    cases = [c for c in (data.get("cases") or []) if isinstance(c, dict)][:MAX_CASES]
    schema = clean(data.get("schema_apply"))
    lines = [MARKER, "## Test cases to verify before review", ""]
    if not cases:
        reason = clean(data.get("no_manual_test_reason")) or "This change has no behavior to test by hand."
        lines += [f"No manual test needed. {reason}"]
        if schema:
            lines += ["", f"@{author} one thing to confirm before review:", ""]
    else:
        lines += [
            f"@{author} run each case on local or dev and tick it once it passes. "
            "Case 1 is the most important one: reply on this PR with a screenshot or video of it passing. "
            "Do both before you request review. "
            "If a case is wrong or does not apply, tick it and reply here with why.",
            "",
        ]
    for i, case in enumerate(cases, 1):
        role = clean(case.get("role"))
        line = f"- [ ] **{i}. {clean(case.get('title'))}**"
        if role:
            # "As An MC admin." -> "As an MC admin."
            if role.split(" ", 1)[0] in ("A", "An", "The", "Any"):
                role = role[0].lower() + role[1:]
            line += f" As {role.rstrip('.')}."
        line += f" {clean(case.get('steps'))} **Expected:** {clean(case.get('expected'))}"
        if i == 1:
            line += " **Screenshot required.**"
        lines.append(line)
    if schema:
        # A deploy does not touch the tenantSchema documents, so the author
        # applies the change to each environment by hand and says so here.
        # "By hand" is fixed wording, not left to the model: a script writes
        # to Firestore directly and skips the validation the editor runs on
        # save.
        lines.append(
            f"- [ ] **Schema applied to every environment.** This PR needs a tenant schema change: {schema} "
            "Apply it by hand in the schema editor, not with a script, so the editor's validation runs. "
            "I applied it to the dev, staging, and prod `tenantSchema` documents."
        )
    return "\n".join(lines)


def evaluate(body: str | None, actor: str = "", evidence: bool = True) -> tuple[str, str]:
    """Map the comment body to a (commit status state, description)."""
    if body is None:
        return "pending", "Waiting for test cases to be generated"
    if WAIVED_MARKER in body:
        return "success", "Waived"
    boxes = BOX.findall(body)
    if not boxes:
        return "success", "No manual test needed"
    done = sum(1 for b in boxes if b != " ")
    if done < len(boxes):
        return "pending", f"{done}/{len(boxes)} confirmed"
    # A screenshot is only owed for a test case; a schema-only list has none.
    if CASE_ONE.search(body) and not evidence:
        return "pending", f"{done}/{len(boxes)} confirmed; reply with a screenshot or video of case 1"
    by = f", last ticked by {actor}" if actor else ""
    return "success", f"{done}/{len(boxes)} confirmed{by}"


def find_comment(repo: str, pr: str, marker: str = MARKER) -> dict | None:
    rc, out = gh([
        "--paginate", f"/repos/{repo}/issues/{pr}/comments?per_page=100", "--jq",
        f'.[] | select(.user.login == "{BOT_LOGIN}") '
        f'| select(.body | contains("{marker}")) | {{id, body, html_url}}',
    ])
    if rc != 0:
        raise SystemExit(f"error: could not list comments on PR #{pr}: {out}")
    found = [json.loads(line) for line in out.splitlines() if line.strip()]
    return found[-1] if found else None


def pr_info(repo: str, pr: str) -> tuple[str, bool]:
    """(head sha, whether the author has posted a screenshot or video).

    HEAD_SHA pins the sha when the caller knows it. The evidence may sit in a
    comment by the PR author, in the description, or pasted into the test
    cases comment itself; someone else's screenshot does not count.
    """
    rc, out = gh([f"/repos/{repo}/pulls/{pr}", "--jq",
                  "{sha: .head.sha, body: (.body // \"\"), author: .user.login}"])
    if rc != 0 or not out:
        raise SystemExit(f"error: could not read PR #{pr}: {out}")
    info = json.loads(out)
    rc, out = gh(["--paginate", f"/repos/{repo}/issues/{pr}/comments?per_page=100", "--jq",
                  f'.[] | select(.user.login == "{info["author"]}" or '
                  f'(.user.login == "{BOT_LOGIN}" and (.body | contains("{MARKER}")))) | .body'])
    if rc != 0:
        raise SystemExit(f"error: could not list comments on PR #{pr}: {out}")
    evidence = has_evidence(info["body"]) or has_evidence(out)
    return os.environ.get("HEAD_SHA", "").strip() or info["sha"], evidence


def set_status(repo: str, sha: str, state: str, description: str, url: str = "") -> None:
    payload = {"state": state, "context": CONTEXT, "description": description[:140]}
    if url:
        payload["target_url"] = url
    rc, out = gh(["--method", "POST", f"/repos/{repo}/statuses/{sha}"], payload)
    if rc != 0:
        raise SystemExit(f"error: could not set status on {sha}: {out}")
    print(f"{CONTEXT}: {state} -- {description}")


def write_comment(repo: str, pr: str, existing: dict | None, body: str) -> dict:
    if existing:
        rc, out = gh(["--method", "PATCH", f"/repos/{repo}/issues/comments/{existing['id']}"], {"body": body})
    else:
        rc, out = gh(["--method", "POST", f"/repos/{repo}/issues/{pr}/comments"], {"body": body})
    if rc != 0:
        raise SystemExit(f"error: could not write the test cases comment: {out}")
    return json.loads(out)


def gate(repo: str, pr: str, comment: dict | None = None, looked_up: bool = False) -> str:
    if not looked_up:
        comment = find_comment(repo, pr)
    # A comment event fires on every PR, including release PRs into staging
    # and prod that never get test cases. Without the bot's comment there is
    # nothing to mirror, so leave such a PR without a status.
    if comment is None and os.environ.get("SKIP_IF_NO_COMMENT", "").lower() == "true":
        print("No test cases comment on this PR; leaving its status alone.")
        return "skipped"
    sha, evidence = pr_info(repo, pr)
    state, description = evaluate(comment["body"] if comment else None,
                                  os.environ.get("ACTOR", ""), evidence)
    set_status(repo, sha, state, description, comment["html_url"] if comment else "")
    try:
        refresh_readiness(repo, pr, comment, state, description, create=False)
    except SystemExit as exc:  # the status is what matters; never fail it over a comment
        print(f"warning: could not refresh the readiness comment: {exc}")
    return state


def cmd_post(repo: str, pr: str) -> int:
    existing = find_comment(repo, pr)
    regenerate = os.environ.get("REGENERATE", "").lower() == "true"
    if existing and not regenerate:
        print("Test cases comment already exists; keeping it.")
        gate(repo, pr, existing, looked_up=True)
        return 0
    try:
        with open(CASES_PATH, encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            raise ValueError("top level is not an object")
    except (OSError, ValueError) as exc:
        print(f"error: no usable {CASES_PATH}: {exc}")
        if existing:
            gate(repo, pr, existing, looked_up=True)
        else:
            set_status(repo, pr_info(repo, pr)[0], "failure",
                       "Test case generation failed; re-run the PR Test Cases workflow")
        return 1
    for dropped in data.get("removed") or []:
        if isinstance(dropped, dict):
            print(f"Not posted (already covered): {clean(dropped.get('title'))} <- {clean(dropped.get('covered_by'))}")
    comment = write_comment(repo, pr, existing, render(data, os.environ.get("PR_AUTHOR", "")))
    gate(repo, pr, comment, looked_up=True)
    return 0


def cmd_waive(repo: str, pr: str) -> int:
    actor = clean(os.environ.get("ACTOR")).replace("@​", "") or "unknown"
    reason = clean(os.environ.get("REASON")) or "no reason given"
    existing = find_comment(repo, pr)
    base = existing["body"] if existing else f"{MARKER}\n## Test cases to verify before review"
    if WAIVED_MARKER not in base:
        base += f"\n\n{WAIVED_MARKER}\nWaived by {actor}: {reason}"
    comment = write_comment(repo, pr, existing, base)
    gate(repo, pr, comment, looked_up=True)
    return 0


SOURCE = re.compile(r"^booking-app/(?:app|lib|components)/.+\.(?:ts|tsx)$")
TEST = re.compile(r"^booking-app/tests/|\.(?:test|spec)\.[jt]sx?$")

READINESS_QUERY = """
query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      mergeable
      closingIssuesReferences(first: 1) { totalCount }
      reviewThreads(first: 100) {
        nodes { isResolved comments(first: 1) { nodes { author { login } body } } }
      }
    }
  }
}
"""


def untested_source(files: list[str]) -> bool:
    """Code under booking-app changed while no test file did."""
    changed = [f for f in files if SOURCE.search(f) and not TEST.search(f)]
    return bool(changed) and not any(TEST.search(f) for f in files)


def open_high_threads(threads: list[dict]) -> int:
    """Unresolved review threads that Claude's review opened as High."""
    count = 0
    for thread in threads:
        first = ((thread.get("comments") or {}).get("nodes") or [{}])[0]
        login = ((first.get("author") or {}).get("login") or "")
        if (not thread.get("isResolved") and login.startswith("github-actions")
                and (first.get("body") or "").lstrip().startswith("**[High]**")):
            count += 1
    return count


def readiness_checks(repo: str, pr: str) -> list[tuple[str, bool | None, str]]:
    """What the old PR checklist asked for, as (name, passed, what to do).

    passed is None when the lookup failed: the check is shown as not run
    rather than accusing the author.
    """
    owner, name = repo.split("/", 1)
    rc, out = gh(["graphql", "-f", f"query={READINESS_QUERY}", "-f", f"owner={owner}",
                  "-f", f"name={name}", "-F", f"number={pr}"])
    if rc == 0:
        data = json.loads(out)["data"]["repository"]["pullRequest"]
        linked = data["closingIssuesReferences"]["totalCount"] > 0
        high = open_high_threads(data["reviewThreads"]["nodes"])
        conflicts = data["mergeable"] == "CONFLICTING"
        checks = [
            ("Issue linked", linked,
             'Add "Closes #123" to the description, or say there why this PR has no issue.'),
            ("Claude's High comments resolved", high == 0,
             f"{high} unresolved. Reply to each one and resolve the conversation."),
            ("No conflicts", not conflicts, "This branch has conflicts with the base branch."),
        ]
    else:
        print(f"warning: readiness query failed: {out}")
        checks = [(label, None, "") for label in
                  ("Issue linked", "Claude's High comments resolved", "No conflicts")]
    rc, out = gh(["--paginate", f"/repos/{repo}/pulls/{pr}/files?per_page=100", "--jq", ".[].filename"])
    if rc == 0:
        checks.insert(1, ("Tests changed with the code", not untested_source(out.splitlines()),
                          "Code under `booking-app/` changed but no test did. Add or update a unit test, "
                          "or say in the description why none is needed."))
    else:
        print(f"warning: could not list changed files: {out}")
        checks.insert(1, ("Tests changed with the code", None, ""))
    return checks


def readiness_body(checks: list[tuple[str, bool | None, str]]) -> str:
    """The one readiness comment: every check with its result, so a PR that
    passes everything shows that plainly instead of showing nothing."""
    ready = all(passed is not False for _, passed, _ in checks)
    lines = [READINESS_MARKER,
             "## Ready for review" if ready else "## Not ready for review yet", ""]
    for label, passed, todo in checks:
        if passed is None:
            lines.append(f"- ➖ {label} (could not be checked)")
        elif passed:
            lines.append(f"- ✅ {label}")
        else:
            lines.append(f"- ❌ **{label}.** {todo}")
    lines += ["", "This comment updates itself as the PR changes."]
    return "\n".join(lines)


def refresh_readiness(repo: str, pr: str, comment: dict | None, state: str,
                      description: str, create: bool) -> None:
    """Keep the single readiness comment in step with the PR.

    create=True on a review request: post it. create=False on every later
    change: only edit the existing one. It is never deleted and never
    duplicated, so the PR carries one comment that ends up all green.
    """
    existing = find_comment(repo, pr, READINESS_MARKER)
    if not existing and not create:
        return
    where = f"[the test cases]({comment['html_url']})" if comment else "the test cases (still being generated)"
    checks = [("Test cases confirmed and screenshot posted", state == "success",
               f"{description}. Tick every box in {where} and reply on this PR with a "
               "screenshot or video of case 1 passing.")]
    checks += readiness_checks(repo, pr)
    body = readiness_body(checks)
    if existing and existing["body"] == body:
        return
    write_comment(repo, pr, existing, body)
    print(body)


def cmd_remind(repo: str, pr: str) -> int:
    comment = find_comment(repo, pr)
    state, description = evaluate(comment["body"] if comment else None, evidence=pr_info(repo, pr)[1])
    refresh_readiness(repo, pr, comment, state, description, create=True)
    return 0


def main() -> int:
    commands = {"post": cmd_post, "waive": cmd_waive, "remind": cmd_remind,
                "gate": lambda repo, pr: gate(repo, pr) and 0}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        print(f"usage: {sys.argv[0]} {{{'|'.join(commands)}}}")
        return 2
    return commands[sys.argv[1]](os.environ["REPO"], os.environ["PR_NUMBER"])


if __name__ == "__main__":
    sys.exit(main())
