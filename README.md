# No three in line

**[Submit one or more RLE configurations](https://thomasprellberg.github.io/ntil/#submit)** · [Submission guide](#contributing) · Use the form for new records, not a pull request.

[Explore the configuration catalogue](https://thomasprellberg.github.io/ntil/) · [100 × 100](https://thomasprellberg.github.io/ntil/#n=100) · [64,000 × 64,000](https://thomasprellberg.github.io/ntil/#n=64000) · [131,072 × 131,072](https://thomasprellberg.github.io/ntil/#n=131072)

Let D(n) denote the largest number of points in an n × n integer grid with no three on a straight line. The configuration itself certifies a lower bound. Two points per row give the upper bound 2n. When a configuration reaches it, the size is settled.

The catalogue records the best verified examples contributed here. It makes no claim of completeness, priority or optimality beyond the elementary upper bound. Choose a grid size on the plot or type it into the table. The blue dots show direct examples. For other sizes, the site compares padding and corner crops of stored examples with the HJSW construction below. A dip in the plot may simply indicate a missing example. The CSV gives the bound and its source for every size from 1 through 131,072, or through the largest stored grid if it is larger.

When a larger configuration replaces an earlier one on the same grid, the earlier example can still give a better crop on a smaller grid. The catalogue keeps these bounds and links to the original RLE.

The table normally lists sizes with a stored configuration and the selected size. Each row shows the best available bound, even when a crop or padding beats the stored example. Choose **Show all sizes** to browse consecutive sizes in groups of 100. Use the arrows below the table to change pages or the arrows beside the board to move one size at a time.

Choose **Density** or **Defect** to switch the plot, board summary and table together. For a configuration with k points, k/n is a lower bound on D(n)/n and 2n − k is an upper bound on the defect 2n − D(n). A defect of zero settles that size.

The **Defect** plot uses a logarithmic scale for positive values by default. A separate green row shows sizes with zero defect. Choose **Linear** under the plot to compare absolute differences. This control is independent of the grid size axis.

Choose **Linear** or **Log** to change the grid size axis without changing its range. Enter a lower and upper limit from 1 to 131,072 and press **Apply** or Enter. **Reset** restores the logarithmic view from 2 to 131,072. The table still accepts grid sizes up to 1,000,000.

Click the board to enlarge it. Click, scroll or pinch to zoom, drag to pan and choose **Fit** to reset the view. Keyboard controls are +, −, the arrow keys and Home. The viewer redraws from the original coordinates at each magnification. RLE and coordinate downloads always contain the full configuration.

Scroll through **Latest updates** to see the 50 most recent catalogue additions and changes to the asymptotic bounds. Select a grid to see its current best configuration. Each timestamp gives the time of the commit on main in UK time. A routine check with unchanged bounds leaves the list alone.

The page checks for updates once a minute while visible and when you return to the tab. It keeps your grid selected. The website generates the history from Git at deployment and publishes it in `live.json` alongside a three-entry preview and the SHA-256 digest of the matching catalogue. The browser only downloads the full table again when the digest changes.

## The 3/2 benchmark

For each n ≥ 6, let p be the largest odd prime with 2p ≤ n. [Hall, Jackson, Sudbery and Wild (1975)](https://doi.org/10.1016/0097-3165(75)90043-6) give 3(p − 1) points on a grid of side 2p. The browser constructs them on demand using xy ≡ 1 (mod p) and the twelve blocks in [Construction 2.7 and Theorem 2.8 of Kovács, Nagy and Szabó](https://arxiv.org/pdf/2508.07632#page=7). Empty rows and columns extend the configuration to size n. The teal segments show where this improves the stored bounds. In the CSV, these rows have method `hjsw` and source size 2p.

Between consecutive HJSW boards we also try the top-left n × n crop of the next larger board (up to side 1,000,000). The CSV records `hjsw-crop` and the larger source side. Ties keep the previous source: a stored configuration takes precedence over padding, and padding over cropping. The viewer and the Python submission check count only the lost boundary strips, subtracting their overlap once; the browser generates the actual coordinates only on demand.

The grey dashed lines in Density view mark 3/2 and 2. The challenge asks for ⌈3n/2⌉ points at the smallest n ≥ 2 where the catalogue falls short. The browser recalculates it whenever the catalogue loads.

## Asymptotic bounds

The plot links to [entry 98a in Terry Tao’s catalogue](https://teorth.github.io/optimizationproblems/constants/98a.html) and marks any bounds strictly between the two grey lines in purple. These bounds apply to C₉₈ = lim inf D(n)/n as n tends to infinity. They play no part in checking individual configurations or setting the challenge. Asterisks follow the source.

GitHub Actions is scheduled to check the [published summary table](https://github.com/teorth/optimizationproblems/blob/main/README.md) every six hours at 04:27, 10:27, 16:27 and 22:27 UTC. A change to either bound or its asterisk triggers a new [snapshot](docs/bounds.json) and site deployment. Otherwise the published timestamp is refreshed weekly. To refresh on demand, run **Verify and publish catalogue** from [Actions](https://github.com/ThomasPrellberg/ntil/actions/workflows/catalogue.yml) on main.

The browser uses the newest of the published snapshot and its own cached result. If neither is available or the newest is at least 24 hours old, it checks the public table directly and stores a successful result locally. The plot shows the date of the result in use. If a check fails or the table is ambiguous, the plot keeps the last good values and flags their date. The finite records load independently.

## Contributing

Choose [**Submit RLE**](https://thomasprellberg.github.io/ntil/#submit). Paste one or more patterns or open one text file. **Check RLE** runs in your browser. Review the results and follow the instructions to submit a single GitHub issue. No fork or pull request is needed.

For a batch, put each square board's `x = n, y = n` header on a new line and finish its pattern with `!`. Blank lines and `#` comments are optional. For example:

```text
x = 3, y = 3
2o$obo$b2o!

x = 4, y = 4
obo$bobo$bobo$obo!
```

These examples already match the catalogue. **Results by board** explains which entries are excluded. The form includes only improvements, keeping the strongest valid board per size (first on ties). Smaller sizes are considered first so that padding is counted. Use a separate submission for each credit.

Use **Credit to** for one or more names or a team name. Leave it blank to display the submitter’s GitHub handle. The credit links to the original issue. Submitting the issue makes the coordinates, credit and submitter’s account public. Agree on credit and publication with contributors beforehand.

To submit directly on GitHub, title the issue `[NTIL] n = 100` with your grid size in place of 100, or `[NTIL] bulk` for two or more boards. Include exactly one fenced block labelled `rle` containing all boards. The optional `Credit to:` line goes before the block and accepts up to 160 characters of plain text. For example,

````text
Credit to: Example team

```rle
x = 3, y = 3
2o$obo$b2o!
```
````

Add references in the issue text. For corrections to published credit, open a separate issue.

The input uses [Conway RLE](https://conwaylife.com/wiki/Run_Length_Encoded). Read from left to right and from top to bottom. A blank cell is `b`, an occupied cell is `o`, `$` advances one row and `!` terminates the pattern. A decimal prefix repeats a symbol. Trailing blank cells may be omitted. In the coordinate export, each line gives x and y, both starting at zero in the upper left.

The workflow checks new or edited issues from their original authors. A submission must beat both the stored bounds and the HJSW construction. It must also pass an independent integer check before the workflow commits the record and publishes the updated site. Use the [Actions log](https://github.com/ThomasPrellberg/ntil/actions) to check the result. Ties leave the catalogue unchanged. A failed check does not establish an upper bound.

GitHub issues have a size limit. The website offers **Download RLE for attachment** when verified configurations are too large to paste. Download the file, open the prepared issue, attach the downloaded `.rle.txt` file to its body using GitHub's attachment control, and submit. Keep the title supplied by the form. The same automatic checks and publication apply; no maintainer upload is needed.

For a direct large submission, use that title, put the optional `Credit to:` line in the issue body, and attach exactly one plain-text `.txt` RLE file (no fenced RLE block). Files must be hosted as GitHub issue attachments, not arbitrary links. A line such as `File SHA-256 <64 hex digits>` is optional and, if supplied, must match the exact bytes. Keep names simple (letters, digits, dots, underscores or hyphens).

The site supports side lengths up to one million. Each submission can contain **up to 256 boards, 8 MB and 262,144 points in total**. Split larger batches. For a single example exceeding the limits, use the command-line checker and open an issue to discuss it. Checking time is quadratic in the number of points per board.

GitHub rechecks every submitted board against the latest records, so the final result can change while an issue waits. A malformed board or a collinear triple does not disqualify the other boards. An invalid attachment, ambiguous submission or exceeded batch limit stops the entire submission. The workflow summary lists results by entry. Improvements are published in one update. The issue closes automatically after publication, or after checking if no improvement remains.

## Verification

For an issue that improves the bound, GitHub Actions checks the new configuration once and rebuilds the catalogue, including crops and padding. Publication uses that exact commit. The workflow checks previously accepted configurations again if it cannot confirm that the previous records and verification code match a successful check. The confirmation is a tiny artifact from a successful run of this workflow on main, named by a hash of the exact records and verification inputs. Public issue runs can upload artifacts without writable cache permissions. Missing, expired or untrusted markers (including API failures) cause a full fallback check; no cached executable or board data is restored.

Manual changes to the records or verification code trigger a full check. The [monthly audit](https://github.com/ThomasPrellberg/ntil/actions/workflows/audit.yml) also checks every stored configuration, including superseded ones, on the first day of each month at 03:17 UTC. You can run the audit manually without republishing the site.

The verifier scans the points through each pivot. It groups directions by their slopes modulo a prime greater than the grid side and resolves collisions by exact integer cross multiplication. It checks vertical triples separately. Each triple would be detected at its earliest pivot.

The plot and CSV use `PLOT_LIMIT` in [tools/catalogue.py](tools/catalogue.py). The browser and issue checker accept up to twice this number of points. Running `python3 tools/catalogue.py build` also updates `docs/limits.js`. Keep the lookup ceiling high enough to include the next HJSW board for crops. Before expanding the range further, check the RLE file size and the time needed to verify submissions and rebuild all stored records.

Run from the repository root with a C++17 compiler and Python 3.10 or later. The browser construction tests also use Node.js 20 or later.

```sh
c++ -O3 -std=c++17 -pthread tools/verify.cpp -o verify
python3 -m unittest discover -s tests
node --test tests/*.test.js
python3 tools/catalogue.py check
python3 tools/catalogue.py build
python3 tools/updates.py
python3 -m http.server --directory docs --bind 127.0.0.1
```

The standalone verifier takes a grid size and point count followed by that many coordinate pairs, separated by whitespace. For example, to check a downloaded coordinate file run

```sh
{ echo 100 188; cat ntil-100-188.txt; } | ./verify
```

## Sources

The initial collection includes configurations from [Achim Flammenkamp’s database](https://wwwhomes.uni-bielefeld.de/achim/no3in/readme.html), [OEIS A272651](https://oeis.org/A272651), [kiro_conic](https://rstation.ai/problems/no_three_in_line/papers/22), [conic_lift_synthesist](https://rstation.ai/problems/no_three_in_line/papers/35/v8) and Thomas Prellberg’s computational searches. Individual records link to sources where available. A collection credit identifies the source of a configuration. It does not imply that its curator was the first to find it. See also the [Leaps in Bounds catalogue](https://leapsinbounds.org/constants/).

The [188-point configuration](docs/boards/100.rle) consists of 47 quarter-turn orbits. It was found on 13 December 2026 using CaLFwSAT with seed 100020.

## Large grid benchmarks

These are the point counts Thomas Prellberg obtained on 26–27 December 2026. The two sequences start at 700 and 1,000 and double at each step. The links open the latest catalogue entry for each size. Improvements at these sizes and anywhere in between are welcome.

| Grid side n | Points k | k/n | Grid side n | Points k | k/n |
|---:|---:|---:|---:|---:|---:|
| [700](https://thomasprellberg.github.io/ntil/#n=700) | 1,220 | 1.74286 | [1,000](https://thomasprellberg.github.io/ntil/#n=1000) | 1,735 | 1.73500 |
| [1,400](https://thomasprellberg.github.io/ntil/#n=1400) | 2,413 | 1.72357 | [2,000](https://thomasprellberg.github.io/ntil/#n=2000) | 3,431 | 1.71550 |
| [2,800](https://thomasprellberg.github.io/ntil/#n=2800) | 4,791 | 1.71107 | [4,000](https://thomasprellberg.github.io/ntil/#n=4000) | 6,818 | 1.70450 |
| [5,600](https://thomasprellberg.github.io/ntil/#n=5600) | 9,507 | 1.69768 | [8,000](https://thomasprellberg.github.io/ntil/#n=8000) | 13,530 | 1.69125 |
| [11,200](https://thomasprellberg.github.io/ntil/#n=11200) | 18,864 | 1.68429 | [16,000](https://thomasprellberg.github.io/ntil/#n=16000) | 26,810 | 1.67562 |
| [22,400](https://thomasprellberg.github.io/ntil/#n=22400) | 37,426 | 1.67080 | [32,000](https://thomasprellberg.github.io/ntil/#n=32000) | 53,085 | 1.65891 |
| [44,800](https://thomasprellberg.github.io/ntil/#n=44800) | 74,123 | 1.65453 | [64,000](https://thomasprellberg.github.io/ntil/#n=64000) | 104,811 | 1.63767 |

The new sweeps used [Reid Ryo Kawane’s density](https://doi.org/10.5281/zenodo.25248575) with a quadratic clock, followed by graph completion and local exchanges. At 16,000 and 32,000 the exchanges started from the [26,727-point](https://github.com/ThomasPrellberg/ntil/issues/28) and [52,971-point](https://github.com/ThomasPrellberg/ntil/issues/29) configurations contributed by Xuanyi Liu, Shixu Liu, Xiaochen Liao and Jingsong Zhou, with Dewei Li, in Chongqing. At 64,000 the starting point was [Prellberg’s earlier 104,749-point configuration](docs/boards/64000-104749.rle).
