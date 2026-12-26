# GDN proxy tests

Run after every GDN proxy deployment:

- in a browser: open `/gdn-tests.html` on the localized host
- from a shell: `npm run test:gdn` (options: `node scripts/check-gdn-tests.js <host> --all --strict`)
- JavaScript files: `npm run test:js-parser`

Each file is loaded from the original site and through the proxy, and compared. Results:

| Status | Meaning |
|---|---|
| PASS | Works |
| WARN | The string is extracted but has no translation yet |
| BLOCKED | Not tested: a project rule turns the feature off, or a rule it needs is not installed |
| FAIL | Broken |

`Swaps` has a published uk-UA translation, so it must be translated wherever it is translatable. Do not unpublish it, or
`attribute & translate` and `Choose <strong>a car</strong>:` from `index.html`.

## What is covered

| File | Features |
|---|---|
| `html.html` | text, inline tags, lists, tables, options, attributes, meta tags, entities, variants |
| `markers.html` | notranslate, opaque, hide, split, swap |
| `links.html` | link rewriting, norewrite |
| `embedded.html` | JSON, JSON-LD and JavaScript inside HTML |
| `large.html` | strings, tags and multibyte characters on chunk boundaries |
| `rules.html` | pre-rewrite, rewrite, regex rewrite, cut, notranslate, include attribute and variant rules |
| `content.json`, `.xml`, `.txt`, `image.png` | other content types |
| HTTP | 404, HEAD, range request, content type, language, compression, redirect |

Not covered: static cache, string ingestion, URL translation, protected sites, POST, statistics.

## Project setup

- Link rewriting and rewrites are BLOCKED while the project has a norewrite rule for `.*`.
- `rules.html`, `content.xml` and `content.txt` need GDN rules: see `scripts/setup-gdn-rules.sh`.

## Adding a check

Add an element with `data-gdn="kind|label"`:

| Kind | Expects |
|---|---|
| `tr` | translated (use a published string) |
| `ext` | extracted; WARN if not translated |
| `same` | unchanged |
| `shape`, `split` | same tags, no `Swaps` left |
| `gone` | the element in `data-gdn-sel` is cut out |
| `link` | the origin host is replaced with the localized one |
| `is` | equals `data-gdn-value`; `@Swaps` is its translation |
| `variant` | its two strings have different hashes |

`data-gdn-uk` is the start of the expected Ukrainian translation, `data-gdn-keep` lists what any translation must
contain, `data-gdn-attr` checks an attribute instead of the text, `data-gdn-needs` lists `rules` and `rewrite`.
