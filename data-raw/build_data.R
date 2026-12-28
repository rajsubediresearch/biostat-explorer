# Rebuilds data/*.csv and js/examples.js from public R packages.
# Rscript data-raw/build_data.R   (from the repository folder; needs internet and MASS)
get_rda <- function(pkg, name) { f <- tempfile(); utils::download.file(sprintf("https://raw.githubusercontent.com/cran/%s/master/data/%s.rda", pkg, name), f, mode = "wb", quiet = TRUE); e <- new.env(); load(f, e); as.data.frame(get(name, e)) }
lab <- function(x, from, to) factor(to[match(x, from)], to)
out <- list()

# 1. NHANES 2009-2012: a random sample of 1,500 different adults
n <- get_rda("NHANES", "NHANES"); n <- n[!duplicated(n$ID) & n$Age >= 20, ]; set.seed(2026); n <- n[sort(sample(nrow(n), 1500)), ]
smoke <- ifelse(n$Smoke100 == "No", "Never", ifelse(n$SmokeNow == "Yes", "Current", "Former"))
out$nhanes <- data.frame(sex = lab(tolower(n$Gender), c("female", "male"), c("Female", "Male")), age = n$Age,
  education = lab(gsub("[^A-Za-z0-9]", "", n$Education), c("8thGrade", "911thGrade", "HighSchool", "SomeCollege", "CollegeGrad"), c("Below 9th grade", "9th to 11th grade", "High school", "Some college", "College graduate")),
  income_ratio = n$Poverty, smoking = factor(smoke, c("Never", "Former", "Current")), active = factor(n$PhysActive, c("No", "Yes")), sleep_hours = n$SleepHrsNight, bmi = n$BMI,
  sbp_first = n$BPSys1, sbp_third = n$BPSys3, cholesterol = n$TotChol, hdl = n$DirectChol, diabetes = factor(n$Diabetes, c("No", "Yes")),
  health = lab(sub("^Vgood$", "Very good", n$HealthGen), c("Poor", "Fair", "Good", "Very good", "Excellent"), c("Poor", "Fair", "Good", "Very good", "Excellent")), check.names = FALSE)

# 2. Birth weight study, Springfield, Massachusetts, 1986
b <- MASS::birthwt
out$birthweight <- data.frame(low_weight = lab(b$low, 0:1, c("No", "Yes")), birth_weight_g = b$bwt, mother_age = b$age, mother_weight_lb = b$lwt, race = lab(b$race, 1:3, c("White", "Black", "Other")),
  smoker = lab(b$smoke, 0:1, c("No", "Yes")), prior_preterm = lab(pmin(b$ptl, 1), 0:1, c("No", "Yes")), hypertension = lab(b$ht, 0:1, c("No", "Yes")), uterine_irritability = lab(b$ui, 0:1, c("No", "Yes")), visits = b$ftv)

# 3. Streptomycin for tuberculosis, 1948: the first modern randomised trial
s <- get_rda("medicaldata", "strep_tb"); cl <- function(x) factor(gsub("_", " ", sub("^[0-9]_", "", x)), gsub("_", " ", sub("^[0-9]_", "", levels(factor(x)))))
rad <- factor(gsub("_", " ", sub("^[0-9]_", "", s$radiologic_6m)), c("Death", "Considerable deterioration", "Moderate deterioration", "No change", "Moderate improvement", "Considerable improvement"))
out$streptomycin <- data.frame(arm = factor(s$arm, c("Control", "Streptomycin")), sex = lab(s$gender, c("F", "M"), c("Female", "Male")), condition = cl(s$baseline_condition), cavitation = lab(s$baseline_cavitation, c("no", "yes"), c("No", "Yes")),
  xray_6m = rad, improved = factor(ifelse(s$improved, "Yes", "No"), c("No", "Yes")), died = factor(ifelse(rad == "Death", "Yes", "No"), c("No", "Yes")))

# 4. Progabide for epilepsy: seizures over the 8-week treatment period
e <- MASS::epil; a <- stats::aggregate(list(seizures = e$y), e[c("subject", "trt", "base", "age")], sum); a <- a[order(a$subject), ]
out$epilepsy <- data.frame(treatment = lab(a$trt, c("placebo", "progabide"), c("Placebo", "Progabide")), age = a$age, baseline_seizures = a$base, seizures = a$seizures, weeks = 8)

# 5. Lung cancer in four Danish cities, 1968-71: counts with people at risk
f <- tempfile(fileext = ".gz"); utils::download.file("https://raw.githubusercontent.com/cran/ISwR/master/data/eba1977.txt.gz", f, mode = "wb", quiet = TRUE); w <- utils::read.table(gzfile(f), header = TRUE, sep = if (grepl(";", readLines(f, 1))) ";" else "")
out$lung_cancer <- data.frame(city = factor(w$city, c("Fredericia", "Horsens", "Kolding", "Vejle")), age_group = factor(w$age, levels(factor(w$age))), population = w$pop, cases = w$cases)

js <- function(x) paste0('"', gsub('"', '\\\\"', x), '"')
lv <- function(d) paste0("{", paste(vapply(names(d)[vapply(d, is.factor, TRUE)], function(v) paste0(js(v), ":[", paste(js(levels(d[[v]])), collapse = ","), "]"), ""), collapse = ","), "}")
con <- file("js/examples.js", "w"); cat("// Made by data-raw/build_data.R. Do not edit by hand.\nwindow.EXAMPLE_DATA = {\n", file = con)
for (k in names(out)) { d <- out[[k]]; f <- file.path("data", paste0(k, ".csv")); utils::write.csv(d, f, row.names = FALSE, na = "", quote = FALSE)
  cat(k, ": {levels: ", lv(d), ",\ncsv: `", paste(readLines(f), collapse = "\n"), "`},\n", sep = "", file = con); cat(k, dim(d), "missing:", sum(is.na(d)), "\n") }
cat("};\n", file = con); close(con)
for (k in names(out)) { print(summary(out[[k]])) }
