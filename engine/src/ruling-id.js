/**
 * The printed form of a ruling id. Pure, no I/O.
 */

const ID_WIDTH = 3;

export const formatId = (id) => `R-${String(id).padStart(ID_WIDTH, '0')}`;
