# Releasing

A release is a `vX.Y.Z` tag on `main`. It becomes a GitHub release with two files:

| File                            | What                                                 |
| ------------------------------- | ---------------------------------------------------- |
| `questra-ai-osl-flow-X.Y.Z.tgz` | The `@questra-ai/osl-flow` package, ready to install |
| `SHA256SUMS`                    | Its checksum: `sha256sum -c SHA256SUMS`              |

## Cutting a release

1. **Prepare it in a pull request.** Run `npm version X.Y.Z --no-git-tag-version`, and give `CHANGELOG.md` a `## X.Y.Z` section. Its text becomes the release notes. Update the version in the readme's install command. Before 1.0, a change that breaks the API, or a change to the graph that makes graphs of two versions differ, increments the minor version. Merge it.
2. **Tag the merged commit.**

   ```sh
   git switch main && git pull
   git tag -a vX.Y.Z -m "OSL Flow X.Y.Z"
   git push origin vX.Y.Z
   ```

The [release workflow](../.github/workflows/release.yml) refuses a tag that is not on `main`, or that `package.json` or the changelog disagrees with. It runs every check, builds the package and publishes the release. If a step fails, nothing is published: fix it in a pull request, delete the tag and tag again. A published release is never replaced. Cut the next version instead.

## Using a release

```sh
npm install https://github.com/Questra-ai/open-survey-flow/releases/download/vX.Y.Z/questra-ai-osl-flow-X.Y.Z.tgz
```

To keep a copy in your own repository instead, download and check it:

```sh
gh release download vX.Y.Z --repo Questra-ai/open-survey-flow
sha256sum -c SHA256SUMS
```

## Turning on npm

The workflow also publishes to npm once the repository variable `NPM_PUBLISH` is `true`. It is off until someone sets it up:

1. Publish one version by hand from a signed-in machine, since npm only trusts a workflow for a package that exists: `npm publish questra-ai-osl-flow-X.Y.Z.tgz --access public`.
2. On npmjs.com, open the package's settings and add this repository's `release.yml` as its trusted publisher. No token is stored.
3. Set the variable: `gh variable set NPM_PUBLISH --body true --repo Questra-ai/open-survey-flow`.

## The playground

Vercel builds the playground from `main` on every merge, and a copy for each pull request. It is not tied to releases.
