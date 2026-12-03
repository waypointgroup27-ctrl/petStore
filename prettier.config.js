// Prettier settings. `npm run format` writes them; `npm run check` fails if a file doesn't match.
// - printWidth 100: the width most of the code was already wrapped at, so the switch changed the
//   fewest files.
// - endOfLine "auto": keep each file's line endings. Git stores LF, but Windows checkouts with
//   core.autocrlf have CRLF, and the check must pass there too.

/** @type {import("prettier").Config} */
export default {
  printWidth: 100,
  endOfLine: "auto",
};
