/**
 * validateManifest — pure manifest shape validator.
 * Accepts a pre-parsed JS object (js-yaml output) and an opts bag.
 * Never throws; accumulates errors and returns { ok, errors[] }.
 * No I/O — file-existence checks are injected via opts.fileExists;
 * optional opts.readFile enables structured DoD sidecar validation.
 */

import { resolveAlias } from './alias-map.js';
import { POLICY_ACTIONS, VERDICTS } from './policy.js';
import { checkFileRef } from './manifest-file-ref.js';
import { validateExtends, registeredBacklogNames } from './extends-validation.js';
import { parseDod, validateDodCriteria } from './dod.js';
import {
  TOP_KEYS,
  PHASE_NAMES,
  PHASE_FIELDS,
  normalizeToolsList,
  GATE_FIELDS,
  PR_FIELDS,
  SCRIPT_FIELDS,
  MODELS_KEYS,
  DEPRECATED_AGENT_NAMES,
  BACKLOG_SOURCES,
  MEMORY_SOURCES,
  INTENTION_SOURCES,
  INTENTION_GATES,
  HYGIENE_GATES,
} from './manifest-vocabulary.js';
import { validateHarness } from './manifest-harness.js';
import { validatePipelineKeys } from './manifest-pipeline-edits.js';

/** A plain tool name: an identifier, no MCP dunder-server-tool shape. */
const PLAIN_TOOL_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** A full MCP tool name: mcp__<server>__<tool>. */
const MCP_TOOL_NAME = /^mcp__[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$/;

export { registeredBacklogNames } from './extends-validation.js';
export { RESERVED_HARNESS_KEYS } from './manifest-harness.js';
export { insertIdError } from './manifest-pipeline-edits.js';

/**
 * Validate the `models` sub-object.
 * @param {Record<string, unknown>} models
 * @param {string[]} errors
 */
function validateModels(models, errors) {
  if (!models || typeof models !== 'object' || Array.isArray(models)) return;
  for (const key of Object.keys(models)) {
    if (MODELS_KEYS.has(key)) continue;
    if (DEPRECATED_AGENT_NAMES.has(key)) {
      errors.push(`models key '${key}' was renamed — use 'harness-triager'`);
      continue;
    }
    errors.push(`unknown models key: ${key} (expected an agent name or 'fallback')`);
  }
}

/**
 * Validate the `gates` sub-object.
 * @param {Record<string, unknown>} gates
 * @param {string[]} errors
 */
function validateGates(gates, errors) {
  if (!gates || typeof gates !== 'object' || Array.isArray(gates)) return;
  for (const key of Object.keys(gates)) {
    if (!GATE_FIELDS.has(key)) {
      errors.push(`unknown gates field: ${key}`);
    }
  }
}

/**
 * Validate the `pr` sub-object.
 * @param {Record<string, unknown>} pr
 * @param {string[]} errors
 */
function validatePr(pr, errors) {
  if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return;
  for (const key of Object.keys(pr)) {
    if (!PR_FIELDS.has(key)) {
      errors.push(`unknown pr field: ${key}`);
    }
  }
}

/**
 * Validate the `paths` sub-object — `dod` as a file-ref, `lessons` as a directory,
 * and renamed keys as refused; all other sub-keys remain inert.
 * When readFile is provided and paths.dod is set, parses the DoD for a structured
 * sidecar and validates any criteria shape found (back-compat: free-text returns null).
 * @param {Record<string, unknown>} paths
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 * @param {(path: string) => string | null} [readFile]
 */
function validatePaths(paths, fileExists, errors, readFile) {
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) return;
  checkFileRef('paths.dod', paths.dod, fileExists, errors);
  checkLessonsDir(paths.lessons, errors);
  checkRenamedPaths(paths, errors);
  if (typeof readFile !== 'function' || !paths.dod) return;
  const content = readFile(paths.dod);
  if (content === null || content === undefined) return;
  let parsed;
  try {
    parsed = parseDod(content);
  } catch (e) {
    errors.push(e.message);
    return;
  }
  if (!parsed) return;
  for (const e of validateDodCriteria(parsed.criteria)) errors.push(e);
}

const RENAMED_PATHS = Object.freeze({
  adr: 'use paths.rulings, and import the ADR directory with rulings-migrate',
});

/**
 * Refuse a renamed `paths` key: nothing reads it, so accepting it would hide the default taking over.
 * @param {Record<string, unknown>} paths
 * @param {string[]} errors
 */
function checkRenamedPaths(paths, errors) {
  for (const [key, remedy] of Object.entries(RENAMED_PATHS)) {
    if (Object.hasOwn(paths, key)) errors.push(`paths.${key} is renamed: ${remedy}`);
  }
}

const REMOVED_TOP_KEYS = Object.freeze({
  relay: 'craft no longer ships the ask relay, delete the key',
});

/**
 * Name the remedy for a removed top-level key: the generic message reads like a typo.
 * @param {string} key
 * @returns {string}
 */
function unknownTopKeyProblem(key) {
  if (Object.hasOwn(REMOVED_TOP_KEYS, key)) return `${key} is removed: ${REMOVED_TOP_KEYS[key]}`;
  return `unknown top-level key: ${key}`;
}

const SAFE_REPO_PATH = /^[A-Za-z0-9._/-]+$/;

/**
 * Validate paths.lessons: a repo-relative directory path. Existence is never checked.
 * @param {unknown} value
 * @param {string[]} errors
 */
function checkLessonsDir(value, errors) {
  if (value === undefined) return;
  // equivalent mutant (`value !== ''` -> true or any sentinel, `startsWith('~')` -> endsWith): SAFE_REPO_PATH needs one character and has no '~', so it rejects '' and any '~' alike
  const repoRelative = typeof value === 'string' && value !== ''
    && !value.startsWith('/') && !value.startsWith('~')
    && !value.split('/').includes('..')
    && SAFE_REPO_PATH.test(value);
  if (!repoRelative) errors.push('paths.lessons must be a repo-relative directory path');
}

const REFERENCE_PROBLEM = 'reference must be a non-empty one-line string of visible characters and plain spaces, such as "git 2.56.1"';
// The text reaches an agent prompt, so a reader of the manifest must see each character of it.
// \p{C} and \p{Z} hold the control, format, surrogate, unassigned and blank characters. The four
// characters named one by one have a glyph with no ink, and no Unicode property tells it.
const NOT_VISIBLE = /(?! )[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}\u2800\u{13441}\u{13442}\u{1D159}]/u;

/**
 * Validate `reference`: one visible line naming the tool the product must match.
 * @param {unknown} value
 * @param {string[]} errors
 */
function checkReference(value, errors) {
  const isVisibleLine = typeof value === 'string' && value.trim() !== '' && !NOT_VISIBLE.test(value);
  if (!isVisibleLine) errors.push(REFERENCE_PROBLEM);
}

/**
 * Validate the `scripts` sub-object.
 * @param {Record<string, unknown>} scripts
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 */
function validateScripts(scripts, fileExists, errors) {
  if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) return;
  for (const [key, value] of Object.entries(scripts)) {
    if (!SCRIPT_FIELDS.has(key)) {
      errors.push(`unknown scripts field: ${key}`);
    }
    checkFileRef(`scripts.${key}`, value, fileExists, errors);
  }
}

/** Non-built-in tracker values that get a targeted hint instead of the generic error. */
const NON_BUILTIN_TRACKERS = Object.freeze(new Set(['github-issues', 'jira', 'linear']));

/**
 * Validate the `backlog` sub-object.
 * @param {unknown} backlog
 * @param {(path: string) => boolean} fileExists
 * @param {Set<string>} adapterNames  registered backlog-adapter names from extends
 * @param {string[]} errors
 */
function validateBacklog(backlog, fileExists, adapterNames, errors) {
  if (typeof backlog !== 'object' || backlog === null || Array.isArray(backlog)) {
    errors.push('backlog must be an object { source, ref }');
    return;
  }

  for (const k of Object.keys(backlog)) {
    if (k !== 'source' && k !== 'ref') {
      errors.push(`unknown backlog field: ${k}`);
    }
  }

  const { source, ref } = backlog;

  if (source === undefined) {
    errors.push('backlog must declare a source (one of file, custom)');
    return;
  }

  if (!BACKLOG_SOURCES.has(source) && !adapterNames.has(source)) {
    if (NON_BUILTIN_TRACKERS.has(source)) {
      errors.push(`backlog source '${source}' is not built-in — use source: custom with a ref to a resolver script`);
    } else {
      errors.push(`unknown backlog source: ${source} (expected one of file, custom)`);
    }
    return;
  }

  if (source === 'file') {
    checkFileRef('backlog.ref', ref, fileExists, errors);
  } else if (source === 'custom') {
    if (typeof ref !== 'string' || ref.trim() === '') {
      errors.push('backlog.ref is required for source custom');
    }
  }
}

/**
 * Validate the `memory` sub-object.
 * @param {unknown} memory
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 */
function validateMemory(memory, fileExists, errors) {
  if (typeof memory !== 'object' || memory === null || Array.isArray(memory)) {
    errors.push('memory must be an object { source, ref }');
    return;
  }

  for (const k of Object.keys(memory)) {
    if (k !== 'source' && k !== 'ref') {
      errors.push(`unknown memory field: ${k}`);
    }
  }

  const { source, ref } = memory;

  if (source === undefined) {
    errors.push('memory must declare a source (one of file, custom)');
    return;
  }

  if (!MEMORY_SOURCES.has(source)) {
    errors.push(`unknown memory source: ${source} (expected one of file, custom)`);
    return;
  }

  if (source === 'file') {
    checkFileRef('memory.ref', ref, fileExists, errors);
  } else if (source === 'custom') {
    if (typeof ref !== 'string' || ref.trim() === '') {
      errors.push('memory.ref is required for source custom');
    }
  }
}

/** Non-built-in intention source values that get a targeted hint instead of the generic error. */
const NON_BUILTIN_INTENTION = Object.freeze(new Set(['rag', 'wiki', 'notion', 'confluence', 'code-graph']));

/**
 * True when value is a list (possibly empty) of non-empty strings.
 * @param {unknown} value
 * @returns {boolean}
 */
function isListOfNonEmptyStrings(value) {
  return Array.isArray(value) && value.every(v => typeof v === 'string' && v.trim() !== '');
}

/**
 * Validate the `intention` sub-object.
 * @param {unknown} intention
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 */
function validateIntention(intention, fileExists, errors) {
  if (typeof intention !== 'object' || intention === null || Array.isArray(intention)) {
    errors.push('intention must be an object { source, ref, gate, covers }');
    return;
  }

  for (const k of Object.keys(intention)) {
    if (k !== 'source' && k !== 'ref' && k !== 'gate' && k !== 'covers') {
      errors.push(`unknown intention field: ${k}`);
    }
  }

  const { source, ref, gate, covers } = intention;

  if (source === undefined) {
    errors.push('intention must declare a source (one of file, custom)');
    return;
  }

  if (!INTENTION_SOURCES.has(source)) {
    if (NON_BUILTIN_INTENTION.has(source)) {
      errors.push(`intention source '${source}' is not built-in — use source: custom with a ref to a resolver script`);
    } else {
      errors.push(`unknown intention source: ${source} (expected one of file, custom)`);
    }
    return;
  }

  if (gate !== undefined && !INTENTION_GATES.has(gate)) {
    errors.push(`unknown intention gate: ${gate} (expected one of advisory, blocking)`);
  }

  if (covers !== undefined && !isListOfNonEmptyStrings(covers)) {
    errors.push('intention.covers must be a list of non-empty strings');
  }

  if (source === 'file') {
    checkFileRef('intention.ref', ref, fileExists, errors);
  // equivalent mutant (ConditionalExpression: `source === 'custom'` → `true`):
  // reached only when source !== 'file' and L246 already narrowed source to
  // {file, custom} via INTENTION_SOURCES.has(source) — so source is always
  // 'custom' here regardless; same behavior for every input.
  } else if (source === 'custom') {
    if (typeof ref !== 'string' || ref.trim() === '') {
      errors.push('intention.ref is required for source custom');
    }
  }
}

/**
 * Record an action into the seen-actions map; push a conflict error if already seen.
 * @param {string} action
 * @param {string} verdict
 * @param {Map<string, string>} seen action → first verdict
 * @param {string[]} errors
 */
function trackPolicyAction(action, verdict, seen, errors) {
  if (seen.has(action)) {
    errors.push(`policy action assigned to multiple verdicts: '${action}' appears in both '${seen.get(action)}' and '${verdict}'`);
  } else {
    seen.set(action, verdict);
  }
}

/**
 * Validate `policy` sub-object (three-list YAML shape).
 * Accumulates errors — no short-circuit after top-level type guard.
 * @param {unknown} policy
 * @param {string[]} errors
 */
function validatePolicy(policy, errors) {
  if (typeof policy !== 'object' || policy === null || Array.isArray(policy)) {
    errors.push('policy must be an object { always, ask, never }');
    return;
  }

  const seen = new Map();

  for (const [verdict, actions] of Object.entries(policy)) {
    if (!VERDICTS.includes(verdict)) {
      errors.push(`unknown policy verdict: '${verdict}' (expected one of ${VERDICTS.join(', ')})`);
      continue;
    }

    if (!Array.isArray(actions)) {
      errors.push(`policy.${verdict} must be a list of action names`);
      continue;
    }

    for (const action of actions) {
      if (!POLICY_ACTIONS.includes(action)) {
        errors.push(`unknown policy action: '${action}' (expected one of ${POLICY_ACTIONS.join(', ')})`);
      } else {
        trackPolicyAction(action, verdict, seen, errors);
      }
    }
  }
}

function validateHygiene(hygiene, errors) {
  if (typeof hygiene !== 'object' || hygiene === null || Array.isArray(hygiene)) {
    errors.push('hygiene must be an object { gate }');
    return;
  }
  for (const k of Object.keys(hygiene)) {
    if (k !== 'gate') errors.push(`unknown hygiene field: ${k}`);
  }
  const { gate } = hygiene;
  if (gate !== undefined && !HYGIENE_GATES.has(gate)) {
    errors.push(`unknown hygiene gate: ${gate} (expected one of advisory, blocking)`);
  }
}

const LESSONS_MAX_INJECTED = 'max_injected';

/**
 * Validate the `lessons` sub-object.
 * @param {unknown} lessons
 * @param {string[]} errors
 */
function validateLessons(lessons, errors) {
  if (typeof lessons !== 'object' || lessons === null || Array.isArray(lessons)) {
    errors.push(`lessons must be an object { ${LESSONS_MAX_INJECTED} }`);
    return;
  }
  for (const k of Object.keys(lessons)) {
    if (k !== LESSONS_MAX_INJECTED) errors.push(`unknown lessons field: ${k}`);
  }
  const value = lessons[LESSONS_MAX_INJECTED];
  if (value !== undefined && !(Number.isInteger(value) && value >= 0)) {
    errors.push(`lessons.${LESSONS_MAX_INJECTED} must be a non-negative integer`);
  }
}

/** Prefix that routes a tool name to the full-MCP shape instead of the plain shape. */
const MCP_TOOL_PREFIX = 'mcp__';
const MAX_TOOL_NAME_LENGTH = 128;

/**
 * True when name matches a plain tool identifier or a full MCP tool name.
 * An `mcp__`-prefixed name is checked against the MCP shape only — it must
 * carry a server AND a tool segment, not just fall back to passing as a
 * plain identifier because underscores are otherwise legal there.
 * @param {unknown} name
 * @returns {boolean}
 */
function isValidToolName(name) {
  if (typeof name !== 'string') return false;
  // `_` belongs to both segment classes AND is the separator, so a non-matching
  // `mcp__` + `_`*n input makes the engine try every split point — quadratic,
  // and reachable from a cloned repo's committed manifest. No real tool name
  // approaches this bound, so rejecting past it costs nothing and turns a hang
  // into a lint failure.
  if (name.length > MAX_TOOL_NAME_LENGTH) return false;
  if (name.startsWith(MCP_TOOL_PREFIX)) return MCP_TOOL_NAME.test(name);
  return PLAIN_TOOL_NAME.test(name);
}

/**
 * Validate phases.<id>.tools — declarative only, never applied at spawn (the
 * Agent/Task spawn surface has no `tools` parameter). A non-empty list of tool
 * names, each plain or full-MCP-shaped; a bare string is sugar for a
 * one-element list, mirroring the `contract:` closed-vocabulary rule.
 * @param {unknown} value
 * @param {string} phaseName
 * @param {string[]} errors
 */
function validateToolsField(value, phaseName, errors) {
  const list = normalizeToolsList(value);
  if (!Array.isArray(list) || list.length === 0 || !list.every(isValidToolName)) {
    errors.push(
      `phases.${phaseName}.tools must be a non-empty list of tool names (plain, or mcp__server__tool)`,
    );
  }
}

/**
 * Validate phases.<id>.turn_budget — unlike tools, this one reaches the agent: it
 * resolves into the injected contract as the per-phase tool-call budget. A numeric
 * string is rejected on purpose, to stay consistent with the pipeline descriptor's
 * own turn_budget rule at the other end of the same resolution chain.
 * @param {unknown} value
 * @param {string} phaseName
 * @param {string[]} errors
 */
function validateTurnBudgetField(value, phaseName, errors) {
  if (!Number.isInteger(value) || value <= 0) {
    errors.push(`phases.${phaseName}.turn_budget must be a positive integer`);
  }
}

/**
 * Per-field value validators, one entry each. A field accepted by PHASE_FIELDS
 * with no entry here is deliberately unchecked at this layer — `execution` is
 * value-checked by validateExecutionValues in resolve.js.
 */
const PHASE_FIELD_VALIDATORS = Object.freeze({
  context: (value, phaseName, errors, fileExists) =>
    checkFileRef(`phases.${phaseName}.context`, value, fileExists, errors),
  override: (value, phaseName, errors, fileExists) =>
    checkFileRef(`phases.${phaseName}.override`, value, fileExists, errors),
  role: (value, phaseName, errors) => requireString(value, `phases.${phaseName}.role`, errors),
  model: (value, phaseName, errors) => requireString(value, `phases.${phaseName}.model`, errors),
  procedure: (value, phaseName, errors) => {
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`phases.${phaseName}.procedure must be a non-empty string`);
    }
  },
  enabled: (value, phaseName, errors) => requireBoolean(value, `phases.${phaseName}.enabled`, errors),
  required: (value, phaseName, errors) => requireBoolean(value, `phases.${phaseName}.required`, errors),
  harness: (value, phaseName, errors) => validateHarness(value, phaseName, errors),
  tools: (value, phaseName, errors) => validateToolsField(value, phaseName, errors),
  turn_budget: (value, phaseName, errors) => validateTurnBudgetField(value, phaseName, errors),
});

function requireString(value, label, errors) {
  if (typeof value !== 'string') errors.push(`${label} must be a string`);
}

function requireBoolean(value, label, errors) {
  if (typeof value !== 'boolean') errors.push(`${label} must be a boolean`);
}

/**
 * Validate a single phase block.
 * @param {string} phaseName
 * @param {Record<string, unknown>} block
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 */
function validatePhaseBlock(phaseName, block, fileExists, errors) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) return;
  for (const [field, value] of Object.entries(block)) {
    if (field === 'skip') {
      // Per-phase skip is inert — redirect to top-level pipeline.skip
      errors.push(`per-phase skip: is inert — use top-level pipeline.skip: [${phaseName}]`);
      continue;
    }
    if (!PHASE_FIELDS.has(field)) {
      errors.push(`unknown field on phase ${phaseName}: ${field}`);
      continue;
    }
    PHASE_FIELD_VALIDATORS[field]?.(value, phaseName, errors, fileExists);
  }
}

/**
 * Validate the `phases` sub-object.
 * Exported for the --harness B4 re-validation call site (pipeline-resolve-main.js).
 * @param {Record<string, unknown>} phases
 * @param {(path: string) => boolean} fileExists
 * @param {string[]} errors
 */
export function validatePhases(phases, fileExists, errors) {
  if (!phases || typeof phases !== 'object' || Array.isArray(phases)) return;
  for (const [phaseName, block] of Object.entries(phases)) {
    if (!PHASE_NAMES.has(resolveAlias(phaseName))) {
      errors.push(`unknown phase: ${phaseName}`);
    }
    validatePhaseBlock(phaseName, block, fileExists, errors);
  }
}

/**
 * Cross-check: a phase cannot be both pipeline.skip'd and phases.<id>.required.
 * Compares canonical ids — pipeline.skip entries and phases keys both resolve via resolveAlias.
 * @param {Record<string, unknown>} manifest
 * @param {string[]} errors
 */
function validateSkipRequiredCollision(manifest, errors) {
  // ?. on manifest itself is redundant: validateManifest returns early for null/undefined
  // before ever calling this function, so manifest is always a plain object here.
  const skip = manifest?.pipeline?.skip;
  const phases = manifest?.phases;
  // typeof phases !== 'object' is redundant: any non-object phases value yields only
  // primitive entries via Object.entries, and those fail the inner typeof block === 'object'
  // check, so no collision can be reported regardless.
  if (!Array.isArray(skip) || !phases || typeof phases !== 'object' || Array.isArray(phases)) return;
  // filter(s => typeof s === 'string') is redundant: non-string skip entries remain
  // non-string after resolveAlias, so they can never Set.has-match a string phase key.
  const skipSet = new Set(skip.filter(s => typeof s === 'string').map(resolveAlias));
  for (const [name, block] of Object.entries(phases)) {
    // typeof block === 'object' is redundant given block.required === true: no truthy
    // non-object value (string, number, function) from YAML/JSON can carry .required === true.
    // Both block && and typeof block === 'object' are needed to guard null (typeof null === 'object').
    if (block && typeof block === 'object' && block.required === true && skipSet.has(resolveAlias(name))) {
      errors.push(
        `phases.${name}.required: true conflicts with pipeline.skip: [${name}] — a phase cannot be both skipped and required`,
      );
    }
  }
}

/**
 * Validate a pre-parsed manifest object.
 * Returns { ok: boolean, errors: string[] }; never throws.
 *
 * @param {Record<string, unknown>|null|undefined} manifest - js-yaml load() output
 * @param {{ fileExists?: (path: string) => boolean, readFile?: (path: string) => string | null }} [opts]
 *   fileExists defaults to "assume present" when omitted; readFile enables structured DoD
 *   sidecar validation when present (default: no DoD content check).
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateManifest(manifest, opts) {
  if (manifest === null || manifest === undefined) return { ok: true, errors: [] };

  const fileExists = typeof opts?.fileExists === 'function' ? opts.fileExists : () => true;
  const readFile = typeof opts?.readFile === 'function' ? opts.readFile : null;
  const errors = [];
  const adapterNames = registeredBacklogNames(manifest.extends);

  for (const [key, value] of Object.entries(manifest)) {
    if (!TOP_KEYS.has(key)) {
      errors.push(unknownTopKeyProblem(key));
      continue;
    }

    switch (key) {
      case 'models':
        validateModels(value, errors);
        break;
      case 'context':
        checkFileRef('context', value, fileExists, errors);
        break;
      case 'gates':
        validateGates(value, errors);
        break;
      case 'pr':
        validatePr(value, errors);
        break;
      case 'scripts':
        validateScripts(value, fileExists, errors);
        break;
      case 'pipeline':
        validatePipelineKeys(value, errors);
        break;
      case 'phases':
        validatePhases(value, fileExists, errors);
        break;
      case 'backlog':
        validateBacklog(value, fileExists, adapterNames, errors);
        break;
      case 'memory':
        validateMemory(value, fileExists, errors);
        break;
      case 'intention':
        validateIntention(value, fileExists, errors);
        break;
      case 'policy':
        validatePolicy(value, errors);
        break;
      case 'hygiene':
        validateHygiene(value, errors);
        break;
      case 'lessons':
        validateLessons(value, errors);
        break;
      case 'reference':
        checkReference(value, errors);
        break;
      case 'extends':
        validateExtends(value, fileExists, errors);
        break;
      case 'paths':
        validatePaths(value, fileExists, errors, readFile);
        break;
      // retrieval, execution: recognized; no sub-validation
    }
  }

  validateSkipRequiredCollision(manifest, errors);

  return { ok: errors.length === 0, errors };
}
