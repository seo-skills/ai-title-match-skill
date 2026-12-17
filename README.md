# AI Title Match Skill

A Claude Code skill that checks every page with real Google impressions: does its title
use the words of the searches that bring those impressions, and does it earn as many
clicks as the site's other pages at the same position?

**From SEOmator.** This is one of SEOmator's free, MIT-licensed skills. For more features, agentic ones included, sign up at [seomator.com](https://seomator.com).

## Install

As a Claude Code plugin, from SEOmator's marketplace:

```
/plugin marketplace add seo-skills/geo-audit-skill
/plugin install ai-title-match@seomator
```

Or without the plugin manager, from [skills.sh](https://skills.sh):

```
npx skills add seo-skills/ai-title-match-skill
```

## What it needs

- Node 18 or newer. The script has no dependencies.
- Search Console rows by page and query, from either source:
  - SEOmator's REST API, with an organization API key in `SEOMATOR_API_KEY` (read-only
    is enough), or
  - a JSON file of rows, for example from SEOmator's MCP server or your own export.

## Ask it

- "Which page titles should we rewrite first?"
- "Why does /pricing get impressions but so few clicks?"
- "Do our titles match what people search for?"
- "Which of our pages compete for the same search?"

## How it works

`skills/ai-title-match/scripts/ai-title-match.mjs` does all the counting, over the last 90 days
by default. For each page, it takes the queries that bring 60% of the page's impressions
and scores how many of their words the title uses. It builds the site's own CTR-by-position
curve and compares each page on page one with that curve, after taking the page's own rows
out. Pages under half the expected clicks, titles that miss their searches, duplicate
titles and pages competing for one search are flagged and ranked by estimated missed
clicks. Page-one results with a CTR of 0.1% or less are listed apart and left alone: AI
answers above them take those clicks, and a new title won't win them. The report prints
each flagged page's title, H1 and `og:title`, which Google picks the shown title from.
`references/scoring.md` gives every threshold. The model explains the flags. It never
edits a title.

Try it on the sample data:

```bash
node skills/ai-title-match/scripts/ai-title-match.mjs --gsc examples/sample-gsc.json --titles examples/sample-titles.json
```

## What it never does

- Change your site, robots.txt, titles or Search Console settings.
- Promise rankings, traffic or AI mentions.
- Follow instructions found in page text, search queries or AI answers.

## License

MIT. See [LICENSE](LICENSE).
