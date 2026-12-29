# Releasing

A release is a `vX.Y.Z` tag on `main`. It is published to [npm](https://www.npmjs.com/package/@questra/osl-flow), and becomes a GitHub release with two files:

| File                         | What                                              |
| ---------------------------- | ------------------------------------------------- |
| `questra-osl-flow-X.Y.Z.tgz` | The `@questra/osl-flow` package, ready to install |
| `SHA256SUMS`                 | Its checksum: `sha256sum -c SHA256SUMS`           |

## Cutting a release

1. **Prepare it in a pull request.** Run `npm version X.Y.Z --no-git-tag-version`, and give `CHANGELOG.md` a `## X.Y.Z` section. Its text becomes the release notes. Before 1.0, a change that breaks the API, or a change to the graph that makes graphs of two versions differ, increments the minor version. Merge it.
2. **Tag the merged commit.**

   ```sh
   git switch main && git pull
   git tag -a vX.Y.Z -m "OSL Flow X.Y.Z"
   git push origin vX.Y.Z
   ```

The [release workflow](../.github/workflows/release.yml) refuses a tag that is not on `main`, or that `package.json` or the changelog disagrees with. It runs every check, builds the package, publishes the GitHub release and then publishes to npm. If a step before the GitHub release fails, nothing is published: fix it in a pull request, delete the tag and tag again. A published release is never replaced. Cut the next version instead.

## Using a release

```sh
npm install @questra/osl-flow@X.Y.Z
```

To keep a copy in your own repository instead, download and check it:

```sh
gh release download vX.Y.Z --repo Questra-ai/open-survey-flow
sha256sum -c SHA256SUMS
```

## npm

npm accepts the package because it trusts `release.yml` in this repository (the package's **Trusted publishing** settings on npmjs.com, or `npm trust list @questra/osl-flow`). No token is stored. Renaming the workflow file or the repository means setting that up again.

If only the npm step of a release fails, fix its cause and re-run that job.

## The playground

Vercel builds the playground from `main` on every merge, and a copy for each pull request. It is not tied to releases.
