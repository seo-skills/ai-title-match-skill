# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- README rewritten for search: a keyword-led title, a short answer up top, question-shaped
  sections, an FAQ and links to the other SEOmator skills.

## [0.1.0] - 2026-12-17

### Added

- The `ai-title-match` skill and its Claude Code plugin manifest.
- `scripts/ai-title-match.mjs`: title coverage of each page's top searches, and click-through
  against the site's own curve for page-one results, over 90 days. Flags duplicate titles
  and pages competing for one search, and lists AI-answer-shaped pages apart. Prints each
  flagged page's title, H1 and `og:title`.
- `references/scoring.md` with every threshold, and sample data in `examples/`.
