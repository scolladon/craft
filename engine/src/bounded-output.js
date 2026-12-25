/**
 * `bounded-output` — lay several text blocks out as one output under a length bound.
 * A block that does not fit is named at the top, with the way to read it.
 *
 * frame: { label, head, standIn }   `head` holds the header lines the caller owns
 * block: { name, title, text, printCall? }
 * folder: { standIn, save(name, text) }   `save` returns the path it wrote
 */

const NONE_PRINTED = 'nothing';

const closed = (text) => text.replace(/\n*$/, '\n');

const section = ({ title, text }) => `===== ${title} =====\n${closed(text)}`;

export function savedLine(label, name, path, text) {
  return `${label}: ${name} saved, read it whole: ${path} (${text.length} characters)`;
}

export function printCallLine(label, name, printCall) {
  return `${label}: ${name} left out, print it in a call of its own: ${printCall}`;
}

function leftOutLine(label, { name, text, printCall }, pathOf) {
  if (printCall) return printCallLine(label, name, printCall);
  return savedLine(label, name, pathOf(name, text), text);
}

function render({ label, head }, printed, leftOutLines) {
  const names = printed.map(({ name }) => name).join(', ') || NONE_PRINTED;
  const header = [...head, ...leftOutLines, `${label}: printed below: ${names}`];
  return header.map(closed).join('') + printed.map(section).join('');
}

// A path is not known before the block is saved: a stand-in of the same length is counted.
function fits(frame, printed, leftOut, limit) {
  const pathOf = (name) => `${frame.standIn}/${name}.txt`;
  const lines = leftOut.map((block) => leftOutLine(frame.label, block, pathOf));
  return render(frame, printed, lines).length <= limit;
}

export function layOut(frame, blocks, limit) {
  if (fits(frame, blocks, [], limit)) return { printed: blocks, leftOut: [] };
  return blocks.reduce(({ printed, leftOut }, block, at) => {
    const undecided = blocks.slice(at + 1);
    return fits(frame, [...printed, block], [...leftOut, ...undecided], limit)
      ? { printed: [...printed, block], leftOut }
      : { printed, leftOut: [...leftOut, block] };
  }, { printed: [], leftOut: [] });
}

export function composeOutput(frame, blocks, limit, folder) {
  const placed = { ...frame, standIn: folder.standIn };
  const { printed, leftOut } = layOut(placed, blocks, limit);
  const saveOf = (name, text) => folder.save(name, text);
  const lines = leftOut.map((block) => leftOutLine(frame.label, block, saveOf));
  return render(frame, printed, lines);
}
