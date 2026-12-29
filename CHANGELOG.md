# Changelog

## 0.2.1

Styling fixes, all in production builds from Vite or another bundler that uses Lightning CSS:

- Steps follow the page's light or dark theme, not the device's.
- Colours no longer disappear when the page has no `color-scheme` in its stylesheets.
- The page's own reset, such as Tailwind's, no longer takes the margin off the map.

## 0.2.0

- On npm, as `@questra/osl-flow`: `npm install @questra/osl-flow @questra/osl`. It was named `@questra-ai/osl-flow`; rename it in your dependencies and imports.
- Needs OSL 0.5.0, the first version named `@questra/osl`.
- Your own controls in `toolbar` keep the look your app gives them.

## 0.1.0

The first release.

- `OslSurveyFlow` and `SurveyFlow` draw an OSL survey as an interactive flow graph in React.
- An earlier version of the survey can be compared with it. New, changed, moved and removed steps stand out, with a list to go through them.
- `surveyFlow`, `flowFromOsl` and `compareFlows` give the same graph and comparison as JSON, in a browser or in Node.
- Works with OSL 0.4.1 and later. See the [readme](README.md) to install it.
