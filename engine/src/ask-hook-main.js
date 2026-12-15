import { REGISTER_DEADLINE_MS, runPluginHook } from './relay/hook-main.js';
import { relayOptInOf } from './relay-opt-in.js';

const loadFrontmatter = () => import('./frontmatter.js');

const CONTROL_CHARACTERS = /[\p{Cc}\u2028\u2029]/gu;
const REPLACEMENT = '?';

// A YAML error's later lines quote the file, and its first line may quote a tag or alias name:
// keep that line alone and keep terminal control characters out of it.
const firstLineOf = (message) => message.split('\n')[0].replace(CONTROL_CHARACTERS, REPLACEMENT);

const unparseable = (error) => ({ problem: `manifest unparseable: ${firstLineOf(error.message)}` });

export const readOptInWith = (loadParser) => async (text) => {
  let parser;
  try {
    parser = await loadParser();
  } catch (error) {
    return { problem: `manifest parser unavailable (${error.code})` };
  }
  let manifest;
  try {
    manifest = parser.parseManifestContent(text);
  } catch (error) {
    return unparseable(error);
  }
  const verdict = relayOptInOf(manifest);
  return verdict.problem ? { problem: `relay refused: ${verdict.problem}` } : verdict;
};

export const runAskHook = ({ stdin, env, stdout, stderr, connect, run, home, loadParser = loadFrontmatter }) =>
  runPluginHook({ stdin, env, stdout, stderr, connect, run, home, readOptIn: readOptInWith(loadParser), registerDeadlineMs: REGISTER_DEADLINE_MS });
