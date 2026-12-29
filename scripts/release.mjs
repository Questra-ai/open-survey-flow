// Release helpers for .github/workflows/release.yml. Each command prints one result, or fails and says what to fix.
//
//   node scripts/release.mjs check <tag>                  a release tag agrees with the repository
//   node scripts/release.mjs notes <version> [<base-url>] the changelog section of a version, with relative links
//                                                         made absolute against <base-url>
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const fail = (message) => {
  console.error(`release: ${message}`);
  process.exit(1);
};

/** The section of CHANGELOG.md headed `## <version>`, without its heading. */
function notes(version) {
  const [, section] = read('CHANGELOG.md').split(new RegExp(`^## ${version.replaceAll('.', '\\.')}(?:\\s.*)?$`, 'm'));
  const text = section?.split(/^## /m)[0].trim();
  return (
    text ||
    fail(`CHANGELOG.md has no "## ${version}" section with release notes. Add one in a pull request before tagging.`)
  );
}

function check(tag = '') {
  const [, wanted] =
    /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(tag) ?? fail(`"${tag}" is not vMAJOR.MINOR.PATCH.`);
  const { version } = JSON.parse(read('package.json'));
  if (version !== wanted)
    fail(
      `package.json says version ${version}, the tag says ${wanted}. Set the version in a pull request before tagging.`,
    );
  notes(wanted);
  return wanted;
}

const [command, argument, base] = process.argv.slice(2);
if (command === 'check') console.log(check(argument));
else if (command === 'notes' && argument) {
  // A release page is not in the repository, so a link relative to it breaks.
  console.log(
    base
      ? notes(argument).replace(/\]\((?!https?:|#|\/|mailto:)([^)\s]+)\)/g, (_, target) => `](${base}/${target})`)
      : notes(argument),
  );
} else fail('usage: release.mjs check <tag> | notes <version> [<base-url>]');
