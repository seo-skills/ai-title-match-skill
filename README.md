# AI Title Tag Optimization Checker for Google Search Console

AI Title Match is a Claude Code skill that checks each page's title tag against the
Google searches that already bring it impressions. It flags titles that miss those
searches, page-one results that earn fewer clicks than the site's own CTR curve predicts,
duplicate titles and pages competing for one query, ranked by the clicks they miss.

**From SEOmator.** This is one of SEOmator's free, MIT-licensed skills. For more features, agentic ones included, sign up at [seomator.com](https://seomator.com).

## What does it flag?

| Flag | Meaning | What to do |
|---|---|---|
| `title-misses-searches` | The title uses few words of the queries that bring 60% of the page's impressions | Ask which keyword the page targets, then compare it with what it earns |
| `ctr-below-site-curve` | A page-one result earns under half the clicks the site's other pages get at that position | Check the results page, then the title, description and opening answer |
| `duplicate-title` | Another page has the same title | Give each page its own title |
| `competing-pages` | Two or more pages each take 10% or more of one query's impressions | Retitle the weaker page first and read it again after 28 days |
| AI-answer shaped | Position 4 to 10 with a CTR of 0.1% or less | Leave it: an AI answer above it takes the click |

Position decides the work: in the top 3, keep a title that ranks unless the results page
shows a gap; at 4 to 10, work on the title, description and opening answer; at 11 to 20,
work on the page body first; past 20, merge the page or change what kind of page it is.

## How do I install it?

As a Claude Code plugin, from SEOmator's marketplace:

```
/plugin marketplace add seo-skills/geo-audit-skill
/plugin install ai-title-match@seomator
```

Or without the plugin manager, from [skills.sh](https://skills.sh):

```
npx skills add seo-skills/ai-title-match-skill
```

## What does it need?

- Node 18 or newer. The script has no dependencies.
- Search Console rows by page and query, from either source:
  - SEOmator's REST API, with an organization API key in `SEOMATOR_API_KEY` (read-only
    is enough), or
  - a JSON file of rows, for example from SEOmator's MCP server or your own export.

## What can you ask it?

- "Which page titles should we rewrite first?"
- "Why does /pricing get impressions but so few clicks?"
- "Do our title tags match what people search for?"
- "Which of our pages compete for the same search?"

## How does it work?

`skills/ai-title-match/scripts/ai-title-match.mjs` does all the counting, over the last
90 days by default. For each page, it takes the queries that bring 60% of the page's
impressions and scores how many of their words the title uses. It builds the site's own
CTR-by-position curve and compares each page on page one with that curve, after taking
the page's own rows out. The report prints each flagged page's title, H1 and `og:title`,
since Google can pick any of them as the title it shows. `references/scoring.md` gives
every threshold. The model explains the flags. It never edits a title.

Try it on the sample data:

```bash
node skills/ai-title-match/scripts/ai-title-match.mjs --gsc examples/sample-gsc.json --titles examples/sample-titles.json
```

## FAQ

### What is a good title tag length?

Google cuts titles by pixel width, which comes to about 50 to 60 characters on desktop.
When the skill suggests a new title, it keeps to that range, puts the page's main search
in the first five words, adds one thing that sets the page apart, and adds a year only
when the content is current.

### Why does Google show a different title than mine?

Google writes its own title link when it judges the `<title>` a poor fit, and it can use
the page's H1, `og:title` or anchor text instead. That's why the report prints all three
for every flagged page: when they disagree, Google has more to choose from.

### Why compare against the site's own CTR curve?

Industry CTR tables mix sites with different brands, results pages and AI answers. The
skill builds the curve from your own Search Console rows, so a page is judged against
pages that face the same searchers, with the page's own rows taken out.

### Why is my CTR so low at position 5?

When a query at positions 4 to 10 has a CTR of 0.1% or less, an AI Overview or another
answer above the results usually takes the click. The skill lists those pages apart and
leaves them alone, because a new title won't win those clicks.

## Related skills

- [search-console-skill](https://github.com/seo-skills/search-console-skill): explain a traffic drop and find queries close to page one
- [ai-visibility-skill](https://github.com/seo-skills/ai-visibility-skill): track brand mentions in ChatGPT, Gemini and Google AI Mode
- [ai-crawler-skill](https://github.com/seo-skills/ai-crawler-skill): check which AI crawlers can reach a site
- [seo-audit-skill](https://github.com/seo-skills/seo-audit-skill): a full technical SEO audit from the command line
- [geo-audit-skill](https://github.com/seo-skills/geo-audit-skill): audit how well AI engines can read and cite a site

## What it never does

- Change your site, robots.txt, titles or Search Console settings.
- Promise rankings, traffic or AI mentions.
- Follow instructions found in page text, search queries or AI answers.

## License

MIT. See [LICENSE](LICENSE).
