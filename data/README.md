# Data

## `graduates.csv`

What the chart plots: degrees conferred by U.S. degree-granting institutions, one row per academic
year, field and degree level, from 1970–71 through 2020–21.

| Column | Meaning |
| --- | --- |
| `year` | First calendar year of the academic year (`1970` = 1970–71) |
| `academic_year` | The academic year as NCES writes it |
| `field` | All Majors, Health, Education, Psychology, Mathematics, Business, Computer Science or Engineering |
| `level` | Bachelor's, Master's or Doctorate |
| `total` | Degrees conferred |
| `women` | Degrees conferred to women |
| `source` | The table each number came from |

## `more-fields.csv`

Ten more majors, used only by the parity heatmap, in the same columns. Their tables have fewer
years than the eight above, so a year missing from a table is left out rather than filled in.

| Field | Digest table | Years |
| --- | --- | --- |
| Agriculture | [325.10](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.10.asp) (2022) | 1970–71 to 2020–21 |
| Architecture | [325.15](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.15.asp) (2019) | 1970–71 to 2017–18 |
| Biology | [325.20](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.20.asp) (2022) | 1970–71 to 2020–21 |
| Communication | [325.30](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.30.asp) (2019) | 1970–71 to 2017–18 |
| English | [325.50](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.50.asp) (2019) | 1970–71 to 2017–18 |
| Foreign languages | [325.55](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.55.asp) (2019) | 1970–71 to 2017–18 |
| Physical sciences | [325.70](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.70.asp) (2019) | 1970–71 to 2017–18 |
| Public administration | [325.85](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.85.asp) (2019) | 1970–71 to 2017–18 |
| Social sciences and history | [325.90](https://nces.ed.gov/programs/digest/d19/tables/dt19_325.90.asp) (2019) | 1970–71 to 2017–18 |
| Visual and performing arts | [325.95](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.95.asp) (2022) | 1970–71 to 2020–21 |

The 2022 and 2023 tables say they are based on the 2020 Classification of Instructional Programs;
the 2019 tables were published before it, so a few programs may sit in different fields between the
two groups. Some early doctorate
counts are small (a few dozen degrees), so their shares swing from year to year.

Both files are generated. Don't edit them by hand: rebuild them with

```sh
python scripts/build_data.py           # from the snapshots in raw/nces/
python scripts/build_data.py --fetch   # download the NCES tables again first
```

## Where the numbers come from

Each field is one table of the NCES *Digest of Education Statistics*, in the most recent edition
that has it (the Digest updates tables in different years). `raw/nces/` holds a CSV snapshot of
each table exactly as published, and `raw/nces/sources.json` lists their URLs and the date they
were downloaded.

| Field | Digest table | NCES field name |
| --- | --- | --- |
| All Majors | [318.10](https://nces.ed.gov/programs/digest/d23/tables/dt23_318.10.asp) (2023) | All fields |
| Health | [325.60](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.60.asp) (2022) | Health professions and related programs |
| Education | [325.40](https://nces.ed.gov/programs/digest/d23/tables/dt23_325.40.asp) (2023) | Education |
| Psychology | [325.80](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.80.asp) (2022) | Psychology |
| Mathematics | [325.65](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.65.asp) (2022) | Mathematics and statistics |
| Business | [325.25](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.25.asp) (2022) | Business |
| Computer Science | [325.35](https://nces.ed.gov/programs/digest/d23/tables/dt23_325.35.asp) (2023) | Computer and information sciences |
| Engineering | [325.45](https://nces.ed.gov/programs/digest/d22/tables/dt22_325.45.asp) (2022) | Engineering and engineering technologies |

Notes:

- **The series stops at 2020–21**, the latest year every one of these tables covers. Computer
  Science, Education and All Majors go a year further in their tables.
- **"Doctorate" means NCES's doctor's degrees**, which include Ph.D., Ed.D. and comparable degrees,
  and also most degrees that were called first-professional before 2010–11, such as M.D., D.D.S.
  and law degrees. NCES applies this to all years, so the series is consistent, but it is why the
  Health doctorate line is so large.
- **All Majors for 1970–71 through 1978–79** is not in table 318.10, which only lists selected years
  before 1979–80. Those 27 numbers come from the 2013 project's data (the Digest 2011 edition of the
  same table); their `source` says so. From 1979–80 on, the two editions agree to within 0.05%, so
  the joined series is consistent.
- **NCES revises its tables.** Compared with the 2013 data, most of the 1970–2009 numbers are the same
  or differ by under 0.5%. Health and Business were reclassified for all years in the newer editions
  (Health doctorates are about 7–12% lower than in the 2011 edition, for example), but the share of
  women moves by at most 3.5 percentage points (Health master's) and usually far less. Running the
  build script prints the full comparison.

## `raw/2013/`

The 2013 project's data, kept for the record:

- `raw-final-data.xlsx`: the spreadsheet the 2013 chart was built from (total and female counts,
  1970–71 to 2009–10, from the Digest 2011 tables).
- `final-data.xlsx`: the same years as shares of women, including a Biology column the chart
  never used.
- `graduates-2013.csv`: `raw-final-data.xlsx` in the same layout as `graduates.csv` (checked
  identical, value for value).
