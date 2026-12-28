# BioStat Explorer

Biostatistics in the browser, for students and researchers. Load a CSV or Excel file, choose an outcome and a predictor, and get the result in plain language with tables, checks, plots and R code.

**Open the app: https://rajsubediresearch.github.io/biostat-explorer/**

Nothing to install. Data stay on your computer.

## What it does

- **Table 1**, overall or by group, with standardised differences
- **Group comparisons:** t-test, ANOVA, paired tests, their rank-based versions, chi-square, Fisher, risk ratio, risk difference, odds ratio, correlation
- **Regression:** linear, logistic, risk ratio (modified Poisson), Poisson and negative binomial with person-time, ordinal, multinomial
- Offers only the methods that suit the variables you chose
- Shows how many rows were left out for missing values, and warns about small groups, separation, unequal spread and overlapping predictors
- R code that repeats each analysis

It does not cover survey weights, repeated measurements beyond pairs, survival analysis, interactions or imputation.

## Checked against R

`tests/` runs 30 analyses and compares 834 numbers with R. The largest relative difference is 0.05%, in a standard error that R approximates numerically.

```
node tests/run.js                      # compare with the saved R results
node tests/run.js --emit               # after changing a method:
Rscript tests/make_reference.R         #   get new results from R
```

## Run it locally

Open `index.html` in a browser. There is no build step.

| Path | Holds |
|---|---|
| `js/stats.js` | distributions, tests and models |
| `js/data.js` | reading files, column types |
| `js/methods.js` | the analyses: sentences, tables, R code |
| `js/plots.js`, `js/app.js` | charts and pages |
| `data/`, `data-raw/` | example data and the R script that makes them |

## Example data

| File | Source | Licence of the R package |
|---|---|---|
| `nhanes.csv` | NHANES 2009–12, 1,500 adults sampled from the NHANES package (CDC data) | GPL (≥ 2) |
| `birthweight.csv` | `MASS::birthwt` | GPL-2 or GPL-3 |
| `streptomycin.csv` | `medicaldata::strep_tb` | MIT |
| `epilepsy.csv` | `MASS::epil`, summed over 8 weeks | GPL-2 or GPL-3 |
| `lung_cancer.csv` | `ISwR::eba1977` | GPL (≥ 2) |

## Citation and licence

Subedi RK. BioStat Explorer. Zenodo. https://doi.org/10.5281/zenodo.20148663

Code: MIT. Charts use [Plotly.js](https://plotly.com/javascript/) and Excel files are read with [read-excel-file](https://gitlab.com/catamphetamine/read-excel-file) (both MIT, in `js/vendor/`).
