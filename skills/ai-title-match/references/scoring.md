# How ai-title-match scores

Detail for the [ai-title-match skill](../SKILL.md): every threshold the script uses, so a
reader can check a verdict by hand.

## The window

The last 90 final days by default: the window ends 3 days ago (Pacific time), the last day
Google has finished counting. Non-branded searches only; when Google gives the property no
brand split, the report says so and `--brand-regex` takes brand queries out.

## Searches that matter

For each page with at least `--min-impressions` (1,000 by default), the script takes the
queries that together bring 60% of the page's named-query impressions, up to 10. The first
of them is the page's top search.

## Title coverage

The share of each query's words found in the title, ignoring case, accents, simple plurals
and common short words ("the", "for", "how").

| | Match | Partial | Miss |
|---|---|---|---|
| One query | 80% or more | 50% or more | below 50% |
| The page (average over its queries, weighted by impressions) | 75% or more | 40% or more | below 40% |

The report also says whether the top search's words show within the title's first five
words.

## The site's curve

CTR at each position (1 to 10 each, then 11-15, 16-20, 21-30 and 31+), from every row of
the pull. A position counts only with 500 impressions or more. Each page is judged against
the curve with its own rows taken out, so a page that holds most of a position on a small
site doesn't set its own benchmark. Expected clicks are the page's impressions at each
position times the rest of the site's CTR there.

## Flags

| Flag | When |
|---|---|
| `title-misses-searches` | The page's coverage is a miss. |
| `ctr-below-site-curve` | Average position better than 10.5 (page one), the curve expects 10 or more clicks, and the page earned under half of them. |
| `ai-answer-shaped` | Average position 3.5 to 10.5 with a CTR of 0.1% or less. Listed apart and left alone; it replaces `ctr-below-site-curve`. |
| `competing-pages` | Two or more scored pages share the same top search. |
| `duplicate-title` | Two or more scored pages carry the same title. |
| `no-title-read` | The page couldn't be fetched, or has no `<title>`. |

Flagged pages are ranked by missed clicks (expected minus actual), an estimate.

## The work by position

| Average position | Work |
|---|---|
| Better than 3.5 | Keep the title unless the results page shows a gap |
| 3.5 to 10.5 | Title, description and opening answer |
| 10.5 to 20.5 | The body first, not the title |
| Past 20.5 | Merge, or change the kind of page |

## What it can't see

- Google hides rare queries. When under half of a page's impressions have a named query,
  the report says so: read that page with less confidence.
- The results page. Whether an AI Overview, a snippet or ads sit above the result is read
  from the results page itself, not from Search Console.
- The title Google shows. Google can rewrite it from the H1, `og:title` or the page's text,
  which is why the report prints all three.
