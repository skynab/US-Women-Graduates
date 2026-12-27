# Women's Share of U.S. Degrees since 1970

An old college project (CS419 Introduction to Visualization, June 2013), updated in 2026: the
percentage of U.S. bachelor's, master's and doctoral graduates who were women, in eight majors, from
1970–71 to 2020–21.

**[See the live charts](https://skynab.github.io/US-Women-Graduates/)**

[![Line charts of women's share of computer science and all degrees since 1970, at three degree levels. Computer science bachelor's peak at 37.1% in 1983–84 and fall to 17.6% in 2010–11.](docs/screenshots/computer-science.png)](https://skynab.github.io/US-Women-Graduates/)

*The rise and fall of women in computer science, one of the trends the page can show on its charts.*

[![Heatmap of women's share of degrees in 17 majors and all majors combined, by year and degree level, from blue (mostly men) to red (mostly women).](docs/screenshots/parity-heatmap.png)](https://skynab.github.io/US-Women-Graduates/)

*Which majors reached parity, and when: blue is mostly men, red is mostly women.*

Click a major above the chart to hide or show it, switch between percentages and the number of women
(log scale), and hover (or tab to the chart and use the arrow keys) to read every major's numbers for
a year at all three degree levels. A second chart, "From bachelor's to doctorate", shows each major's
share of women at the three degree levels for one year, with a slider and a Play button to move
through the years. A parity heatmap then shows 18 majors (the eight above plus ten more) year by year,
colored from mostly men through even to mostly women. A race and ethnicity view shows women's share of
each group's degrees since 1976–77, and small radar charts compare the groups by major for the latest
years: how often each group earns a major compared with its share of all degrees, or women's share
within each group.

Under each chart, a collapsible "Trends in this chart" panel shows one finding at a time (the rise and
fall of women in computer science, the majors that gain women at the doctorate, and so on), with
Previous / Next and buttons that set the chart to show it. The page also offers the numbers as tables
and CSV files, and a "How this was made" note on the original project and what changed in 2026.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page, including every chart's trend notes and the "How this was made" note |
| `js/trends.js` | The trend panels under each chart: one story at a time, with Previous / Next |
| `js/popups.js` | Closes a chart's popup when you tap outside it on a touch screen |
| `js/chart.js` | The main chart, the major filters and its trend stories, drawn with [D3 v7](https://d3js.org/) (loaded from jsDelivr) |
| `js/pipeline.js` | The "From bachelor's to doctorate" chart; it uses the data and filters from `js/chart.js` |
| `js/heatmap.js` | The parity heatmap; it loads `data/graduates.csv` and `data/more-fields.csv` itself |
| `data/more-fields.csv` | Ten more majors for the heatmap (generated) |
| `js/race.js` | The race and ethnicity trend chart and radars; it loads `data/race.csv` and `data/race-fields.csv` |
| `data/race.csv`, `data/race-fields.csv` | Degrees by race/ethnicity and sex, over time and by major (generated) |
| `css/style.css` | Styles |
| `docs/screenshots/` | The screenshots in this README |
| `data/graduates.csv` | The data the chart plots (generated; see below) |
| `data/README.md` | Where the numbers come from, and how NCES's revisions affect them |
| `data/raw/nces/` | Snapshots of the NCES tables the data is built from |
| `data/raw/2013/` | The 2013 project's spreadsheets and data, kept for the record |
| `scripts/build_data.py` | Builds `data/graduates.csv` from the snapshots, and can re-download them |

## Run it locally

The page loads its data with `fetch`, so it needs to be served over HTTP. Opening `index.html`
straight from disk shows an error instead of the chart. From this folder:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Add or change a trend

Each trend is an `<article class="story">` inside a chart's `<details class="trend-notes">` panel in
`index.html`; the panel shows them one at a time. Its buttons say what the chart should show in data
attributes, so a new story needs no JavaScript. For the main chart:

```html
<button type="button" class="story-button"
  data-show="Computer Science; All Majors"
  data-mode="percent"
  data-years="1983-2010"
  data-marks="Computer Science, Bachelor's, 1983; Computer Science, Bachelor's, 2010"
  data-caption="One sentence added to the chart's subtitle.">Show the share</button>
```

`data-show` lists the majors to show, `data-mode` is `percent` or `count`, `data-years` shades a range
of years, and `data-marks` marks points as major, degree level and year (years are the first year of
the academic year, so `1983` is 1983–84). The values on marked points come from the data. While a
story is on the chart, Previous / Next in its panel move the chart to the next story too.

The other charts take:

| Chart | Attributes | Example |
| --- | --- | --- |
| Pipeline | `data-pipeline-year`, `data-pipeline-pick` (majors, separated by `;`) | `data-pipeline-year="2020" data-pipeline-pick="Engineering; Business"` |
| Heatmap | `data-heatmap-rows` (majors, separated by `;`) | `data-heatmap-rows="English; Foreign languages"` |
| Race trend | `data-race-focus` (a group) | `data-race-focus="Black"` |
| Race radars | `data-race-radars="view\|level\|major\|who\|year"` | `data-race-radars="groups\|Bachelor's\|Engineering\|women\|2021"` |

A pipeline story draws the majors it picks out even when they are hidden above the main chart, and
Previous / Next in its panel move to the next story while one is showing. Clicking an active pipeline,
heatmap or race button again undoes it. The numbers in the story text are written
by hand, so check them if you rebuild the data.

## Update the data

```sh
python scripts/build_data.py --fetch
```

This downloads the NCES tables again, saves new snapshots in `data/raw/nces/`, rebuilds
`data/graduates.csv`, and prints how the numbers compare with the 2013 data. To add newer years once
every table has them, raise `LAST_YEAR` in the script. To use a newer Digest edition of a table,
change its edition in `TABLES`. It needs only Python 3.9 or later; there's nothing to install.

## Publish with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick the branch and `/ (root)`, and save.

After a minute or so the site is live at `https://<your-username>.github.io/Female-Graduates-InfoVis/`.
The empty `.nojekyll` file tells Pages to serve the files as they are, without running Jekyll.

## Sources

U.S. Department of Education, National Center for Education Statistics, *Digest of Education
Statistics*: tables 318.10, 325.25, 325.35, 325.40, 325.45, 325.60, 325.65 and 325.80 (2022 and 2023
editions), and the 2011 edition for All Majors from 1970–71 to 1978–79. `data/README.md` has the
links and the details.

The 2013 version used:

1. NCES, *Digest of Education Statistics 2011*, chapter 3 (degrees):
   <https://nces.ed.gov/programs/digest/2011menu_tables.asp>
2. NCES publication 97-982: <https://nces.ed.gov/pubs97/97982.pdf>
3. U.S. Census Bureau, *Statistical Abstract of the United States 2012*, table 299:
   <https://www2.census.gov/library/publications/2011/compendia/statab/131ed/tables/12s0299.pdf>
