# OSL Flow

Draws a survey written in [Open Survey Language (OSL)](https://github.com/Questra-ai/open-survey-language) as an interactive flow graph, in React, and shows what changed between two versions.

**[Try it in the playground](https://osl-playground.vercel.app)**: write or paste any OSL and watch its graph beside it. Everything runs in your browser.

![The playground, with a survey's code on the left and its flow graph on the right](docs/images/playground.png)

- **The whole route.** Conditions, skips, screen-outs, quotas, loops, random blocks, automatic answers and every way the survey can end.
- **Conditions in words.** `Q1.value == 2` reads _Q1 is “No”_, with the code one click away.
- **What depends on what.** Open a question to see which answers it uses and where its own answer is used.
- **What changed.** Give it an earlier version and new, changed, moved and removed steps stand out while the rest steps back, each with what it was and what it is now.
- **No server.** OSL compiles in the browser, or draw the graph wherever you like and pass it along as JSON.

Working draft: the API may change before 1.0. The [changelog](CHANGELOG.md) says when it does.

## Install

Neither this package nor OSL is on npm yet. Install both from their GitHub releases:

```sh
npm install \
  https://github.com/Questra-ai/open-survey-flow/releases/download/v0.1.0/questra-ai-osl-flow-0.1.0.tgz \
  https://github.com/Questra-ai/open-survey-language/releases/download/v0.4.1/questra-ai-osl-0.4.1.tgz
```

It needs React 18.2 or later.

## Draw OSL in the browser

```tsx
import { useEffect, useState } from 'react';
import { createBrowserParser } from '@questra-ai/osl/browser-parser';
import wasm from '@questra-ai/osl/browser-parser/parser.wasm.gz?url'; // Vite. Any URL that serves the file works.
import { OslSurveyFlow } from '@questra-ai/osl-flow/react/osl';
import '@questra-ai/osl-flow/styles.css';

type Parser = Awaited<ReturnType<typeof createBrowserParser>>;

export function Survey({ source, earlier }: { source: string; earlier?: string }) {
  const [parser, setParser] = useState<Parser>();
  useEffect(() => {
    void createBrowserParser(wasm).then((loaded) => setParser(() => loaded));
  }, []);
  return (
    <div style={{ height: 600 }}>
      <OslSurveyFlow source={source} earlierSource={earlier} earlierLabel="version 1" parser={parser} />
    </div>
  );
}
```

The viewer fills its parent, so give the parent a height. While the OSL has a mistake, the last version without one stays up.

**One line of bundler setup.** `@questra-ai/osl/core` can also run in Node, and bundlers follow its import of a Node parser that a browser never uses. Point that import at the stand-in this package ships. In Vite:

```js
// vite.config.js
export default {
  resolve: { alias: { '@cdktf/hcl2json': '@questra-ai/osl-flow/browser-parser-stub' } },
};
```

In webpack it is the same alias under `resolve.alias`.

## Draw on the server, show in the browser

A graph is plain JSON. Drawn elsewhere, the page needs neither OSL nor the setup above.

```js
import { parseHcl } from '@questra-ai/osl/core';
import { flowFromOsl } from '@questra-ai/osl-flow';

const { graph, error } = await flowFromOsl(source, parseHcl);
```

```tsx
import { SurveyFlow } from '@questra-ai/osl-flow/react';
import '@questra-ai/osl-flow/styles.css';

<SurveyFlow graph={graph} earlier={earlierGraph} earlierLabel="revision 3" />;
```

Draw both graphs with one version of this package. Fingerprints in the graph can differ between versions, and a comparison would report changes nobody made.

## `SurveyFlow`

`OslSurveyFlow` takes all of these but `graph` and `earlier`. In their place it takes `source`, `earlierSource`, `parser` and `options`.

| Prop                 | What it does                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `graph`              | The survey, from `surveyFlow` or `flowFromOsl`                                                                                   |
| `earlier`            | An earlier version to compare it with                                                                                            |
| `earlierLabel`       | What to call that version, after the word “since”                                                                                |
| `onSelect`           | Called with the step the reader opens, or `null`. The playground uses it to go to the code                                       |
| `toolbar`            | Your own controls, beside the search                                                                                             |
| `notes`              | Anything your graph could not show exactly, for the reader to know                                                               |
| `theme`              | `light`, `dark` or `system`. Without it, the viewer follows the page's `color-scheme`, a `.dark` class or `data-theme`           |
| `className`, `style` | For the outer element. Set `--oslf-surface`, `--oslf-text`, `--oslf-border` and the others in [styles.css](src/styles.css) there |

## Without React

| Function                              | What it gives                                                            |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `flowFromOsl(source, parser)`         | `{ graph, program }`, or `{ error }` with the first mistake and its line |
| `surveyFlow(program, options)`        | The graph of a program you have already compiled                         |
| `compareFlows(before, after)`         | Every difference, by step and as a list                                  |
| `drawChanges(before, after, changes)` | One graph with the removed steps where they were                         |
| `withoutCalculations(graph)`          | The graph without calculated values, which respondents never see         |
| `linksOf(graph)`                      | Which steps a step uses and is used by                                   |

[contracts.ts](src/contracts.ts) describes the graph, with Zod schemas under `@questra-ai/osl-flow/contracts`.

## What it cannot show

- **Lists only an answer settles.** Where the options depend on something OSL does not write out, such as an option labelled with what the respondent typed, the viewer says the list is worked out from earlier answers. If you can work it out, pass `options.choicesOf`.
- **The order inside a random block.** It is marked as random and drawn in the order it is written.
- **Whether a route can happen.** The graph shows every route the code allows, including one that needs two conditions no respondent can meet together.

## Develop

```sh
npm install
npm run dev            # the playground, running the package from source
npm test
npm run check          # types
npm run test:package   # install the packed package in a new app and build it
```

The graph is worked out in [src/graph.ts](src/graph.ts), compared in [src/changes.ts](src/changes.ts) and drawn by [src/react](src/react). The playground is in [playground](playground).

Found a survey it draws wrongly? [Open an issue](https://github.com/Questra-ai/open-survey-flow/issues) with a small made-up survey that shows it, or send a fix: see [contributing](CONTRIBUTING.md). Releases are described in [releasing](docs/releasing.md).

## License

[Apache-2.0](LICENSE). Made by [Questra](https://www.questra.ai). The Questra name and logo are not covered by the license.
