# Female-Graduates-InfoVis

An old college project (CS419 Introduction to Visualization, June 2013) plotting the percentage of
U.S. bachelor's, master's and doctoral graduates who were women, in eight majors, from 1970 to 2009.

Click a major in the legend to hide or show it, hover to line up a year across the three degree
levels, and switch between percentages and the number of women (log scale) under the chart.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page |
| `js/chart.js` | The chart, drawn with [D3 v7](https://d3js.org/) (loaded from jsDelivr) |
| `css/style.css` | Styles |
| `data/graduates.csv` | The data: one row per year, field and degree level, with total graduates and women graduates |

Years are academic years: `1970` means 1970–71, and the last year, `2009`, is 2009–10.

## Run it locally

The page loads its data with `fetch`, so it needs to be served over HTTP. Opening `index.html`
straight from disk shows an error instead of the chart. From this folder:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Publish with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.

After a minute or so the site is live at `https://<your-username>.github.io/Female-Graduates-InfoVis/`.
The empty `.nojekyll` file tells Pages to serve the files as they are, without running Jekyll.

## Sources

1. NCES, *Digest of Education Statistics 2011*, chapter 3 (degrees):
   <https://nces.ed.gov/programs/digest/2011menu_tables.asp>
2. NCES publication 97-982: <https://nces.ed.gov/pubs97/97982.pdf>
3. U.S. Census Bureau, *Statistical Abstract of the United States 2012*, table 299:
   <https://www2.census.gov/library/publications/2011/compendia/statab/131ed/tables/12s0299.pdf>
