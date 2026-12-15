import { runPluginHook } from './relay/hook-main.js';
import { relayOptInOf } from './relay-opt-in.js';

const loadFrontmatter = () => import('./frontmatter.js');

// A YAML error's later lines quote the file. Its first line may still quote a tag or an alias name.
const unparseable = (error) => ({ problem: `manifest unparseable: ${error.message.split('\n')[0]}` });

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
  runPluginHook({ stdin, env, stdout, stderr, connect, run, home, readOptIn: readOptInWith(loadParser) });
