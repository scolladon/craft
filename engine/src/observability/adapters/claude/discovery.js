/**
 * Claude transcript discovery: walks the pinned projects-root shape and labels
 * each sub-agent transcript from its sidecar.
 *
 *   <root>/*.jsonl                                            main-loop transcripts
 *   <root>/<sessionId>/subagents/agent-*.jsonl                sub-agent transcripts
 *   <root>/<sessionId>/subagents/workflows/<dir>/agent-*.jsonl
 *                                                             transcripts of the agents a workflow started
 *   agent-*.meta.json, next to each agent transcript          sidecar carrying agentType
 *
 * The walk is pinned to exactly this shape rather than a generic recursive
 * descent. A `memory/` directory already sits in the real projects root and
 * upstream may add more; a generic walk would descend into anything it finds
 * and hand the parser files whose shape it has never seen. Gating on the
 * literal `subagents` and `workflows` child names and the `agent-` prefix means
 * an upstream layout change breaks discovery loudly — nothing matches, nothing
 * emits — instead of degrading silently by feeding the parser the wrong bytes.
 *
 * This module performs no I/O of its own: `listDir` and `readText` are
 * injected ports, already resolved and containment-checked by the front
 * door. That keeps discovery unit-testable against fakes with zero
 * filesystem, and keeps containment un-bypassable by adapter code even in
 * principle — this module never holds a path outside the ports it receives.
 *
 * The sidecar's `agentType` is the only field taken from it; every other
 * field (for example `description`, `toolUseId`, `spawnDepth`, `model`) is
 * read and discarded at this boundary and never reaches a `context`, so it can
 * never leak into a report.
 */

/**
 * @typedef {{ relPath: string, context: object }} TranscriptEntry
 */

const SUBAGENTS_DIR = 'subagents';
const WORKFLOWS_DIR = 'workflows';
const TRANSCRIPT_SUFFIX = '.jsonl';
const SIDECAR_SUFFIX = '.meta.json';
const SUBAGENT_PREFIX = 'agent-';
// the sidecar's agentType is untrusted upstream content — this pattern is a
// shape/length bound for report hygiene only (stock Claude Code agent types
// like `Explore` and `Plan` are capitalised, so the bound must accept them).
// It is NOT what stops a prototype-pollution key (e.g. "constructor", which
// passes this pattern cleanly) from resolving as a bogus phase or price
// entry downstream — that protection is `Object.hasOwn` at every lookup
// site (phaseFromAgentType, lookupPrices), not this pattern. A value failing
// this shape is treated identically to a missing sidecar: no label,
// counted — never a throw.
const AGENT_TYPE_PATTERN = /^[A-Za-z][A-Za-z0-9:_-]{0,63}$/;

const NOTHING_FOUND = Object.freeze({ entries: [], unreadable: 0 });
const UNREADABLE_DIR = Object.freeze({ entries: [], unreadable: 1 });

const inOrder = (names) => [...names].sort();

const merge = (parts) => ({
  entries: parts.flatMap((part) => part.entries),
  unreadable: parts.reduce((total, part) => total + part.unreadable, 0),
});

/**
 * @param {{ listDir: (relPath: string) => string[] | null,
 *           readText: (relPath: string) => string | null }} ports
 *   listDir returns null when it could not list (containment refusal, ENOENT,
 *   EACCES, ENOTDIR) and [] when it listed an empty directory — collapsing
 *   both to [] would make an empty subagents/ (a normal no-op) indistinguishable
 *   from an unlistable one (a counted skip the advisory reporting needs).
 *   Both ports never throw.
 * @returns {{ entries: TranscriptEntry[], unreadable: number }}
 */
export function discover(ports) {
  const names = ports.listDir('');
  if (names === null) return NOTHING_FOUND;
  return merge(inOrder(names).map((name) => discoverRootChild(ports, name)));
}

// A probe that comes back null is the normal negative answer for a name that
// is not a session directory at all (a stray file, something this walk has no
// business in) — not an anomaly, so it is never counted. A listing with no
// `subagents` child refuses memory/ and any other non-session directory BY SHAPE.
function discoverRootChild(ports, name) {
  if (name.endsWith(TRANSCRIPT_SUFFIX)) {
    return { entries: [{ relPath: name, context: { sourceKind: 'main' } }], unreadable: 0 };
  }
  const names = ports.listDir(name);
  if (names === null || !names.includes(SUBAGENTS_DIR)) return NOTHING_FOUND;
  return discoverNamedDir(ports, `${name}/${SUBAGENTS_DIR}`, discoverSubagents);
}

// The directory WAS named in its parent's listing. When it still cannot be
// listed it is an unreadable directory, a stray file, or a symlink whose realpath
// escaped the read root and was refused by containment. Surprising enough to
// count; never followed, never partially trusted.
function discoverNamedDir(ports, dir, discoverNames) {
  const names = ports.listDir(dir);
  return names === null ? UNREADABLE_DIR : discoverNames(ports, dir, inOrder(names));
}

function discoverSubagents(ports, dir, names) {
  const direct = discoverAgents(ports, dir, names);
  if (!names.includes(WORKFLOWS_DIR)) return direct;
  return merge([direct, discoverNamedDir(ports, `${dir}/${WORKFLOWS_DIR}`, discoverWorkflows)]);
}

// Every child is walked, whatever its name: a filter on the name would lose
// agents in silence the day upstream renames the directories.
function discoverWorkflows(ports, dir, names) {
  return merge(names.map((name) => discoverNamedDir(ports, `${dir}/${name}`, discoverAgents)));
}

function discoverAgents(ports, dir, names) {
  return { entries: names.filter(isAgentTranscript).map((name) => agentEntry(ports, dir, name)), unreadable: 0 };
}

function isAgentTranscript(name) {
  return name.startsWith(SUBAGENT_PREFIX) && name.endsWith(TRANSCRIPT_SUFFIX);
}

// The sidecar name is derived from the two named suffix constants, not a
// re-hardcoded literal: isAgentTranscript already confirmed the suffix.
function agentEntry({ readText }, dir, name) {
  const sidecarName = name.slice(0, -TRANSCRIPT_SUFFIX.length) + SIDECAR_SUFFIX;
  const agentType = parseAgentType(readText(`${dir}/${sidecarName}`));
  return { relPath: `${dir}/${name}`, context: { sourceKind: 'subagent', agentType } };
}

// The sidecar is an undocumented upstream file: absent, unreadable,
// malformed, and present-but-no-agentType all converge on the same outcome
// here — no label — rather than throwing partway through discovery.
function parseAgentType(raw) {
  // equivalent mutant (false): JSON.parse(null) coerces to JSON.parse("null") === null
  // (verified), so `parsed.agentType` below throws on the null `parsed` and the
  // catch already returns null — same result as this early return.
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed.agentType === 'string' && AGENT_TYPE_PATTERN.test(parsed.agentType)
      ? parsed.agentType
      : null;
  } catch {
    return null;
  }
}
