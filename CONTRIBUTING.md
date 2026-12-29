# Contributing

Contributions are welcome. OSL Flow is licensed under the [Apache License 2.0](LICENSE), and contributions are accepted under that same license, as its section 5 describes. There is no contributor license agreement. Follow the [code of conduct](CODE_OF_CONDUCT.md), and report vulnerabilities as the [security policy](SECURITY.md) describes, not in a public issue.

## Reporting a survey that is drawn wrongly

Make the smallest OSL that shows it, say what the graph does and what you expected. The [playground](https://osl-playground.vercel.app) is the quickest way to check. **Use made-up questions.** Never post a real client's questionnaire.

## Sending a change

1. Open a pull request against `main`. It gets its own copy of the playground to try.
2. Run `npm run check`, `npm run lint`, `npm test` and `npm run test:package`. `npm run format` fixes the formatting.
3. Cover a change to what the graph says with a test in `tests/`. Appearance is checked by eye: put before and after pictures in the pull request, in light and dark.
4. Say what changed for people who use the package in `CHANGELOG.md`, under the next version.

The graph follows OSL's rules, so a question about what a survey means is settled by the [OSL specification](https://github.com/Questra-ai/open-survey-language/tree/main/spec). Do not name survey vendors or their formats in code, tests or examples.
