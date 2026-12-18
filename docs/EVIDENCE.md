# Where the training and nutrition rules come from

Every rule the app coaches with is listed here with what backs it. **Research** means a published study or meta-analysis says so. **Practice** means it is common coaching practice that fits the research but hasn't been tested as a rule itself. When you change or add a rule, update this file, and say which of the two it is.

Checked: December 2026.

## Training

| Rule in the app | Backing | Source |
|---|---|---|
| Aim for about 10–20 hard sets per muscle a week for focus muscles. More sets grow more muscle, with diminishing returns. Growth is still detectable from about 4 sets a week, so non-focus muscles are only flagged under 4. | Research | Pelland et al. 2025, *Sports Med* ([doi](https://doi.org/10.1007/s40279-025-02344-w)); Schoenfeld, Ogborn & Krieger 2017, *J Sports Sci* |
| A lift's main muscles count a full set and helping muscles half a set (`muscleWork`). | Research | Pelland et al. 2025: the "fractional" method predicted growth best |
| Take most sets to 0–2 reps short of failure; isolation moves can go to failure. | Research | Robinson et al. 2024, *Sports Med* ([doi](https://doi.org/10.1007/s40279-024-02069-2)): growth improves as sets end closer to failure |
| Rep ranges from 6 to 20 all build muscle when sets are hard. | Research | Schoenfeld et al. 2017, *J Strength Cond Res* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/28834797/)): similar growth across loads; heavier loads are better for max strength |
| Rest at least 90 seconds on isolation moves and 2–3 minutes on compounds. | Research for "over a minute"; practice for 2–3 minutes | Singer et al. 2024, *Front Sports Act Living* ([doi](https://doi.org/10.3389/fspor.2024.1429789)): a small benefit to resting over 60 s, none detected past 90 s. Longer rests on heavy compounds keep the weight on the bar. |
| Double progression: add a rep until every planned set is at the top of the range, then add weight (`targetFor`). Extra sets after the planned ones (a drop set) don't block the jump. | Research | Plotkin et al. 2022, *PeerJ* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/36199287/)): adding load or adding reps gave similar growth and strength in trained lifters |
| Progress counts reps as well as weight (`stallOf`): more weight, more total reps at the same weight, or a new best estimated 1-rep max. | Research for counting reps; Practice for the exact test | Follows from Plotkin et al. 2022: if adding reps is progression, a lift gaining reps on its later sets isn't stalled. Comparing reps at a fixed weight also avoids the 1-rep-max formula, which is least accurate above about 10 reps (Reynolds et al. 2006, *J Strength Cond Res*). |
| No scheduled deloads. | Research (one trial) | Coleman et al. 2024, *PeerJ* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/38274324/)): a week off mid-program gave no extra growth and slightly less strength |
| A stall is 3+ sessions over 2+ weeks without progress; back off about 10% once, in whole jumps, and build back up from there (`stallOf`, `backoffFor`). A session about 8%+ lighter starts the count over. Light moves where one jump is more than 20% keep their weight. | Practice | No direct trial. The definition, the 10% and the 20% limit are conventions. The back-off is applied once so targets don't keep dropping. |
| Warm-ups on heavy lifts (`warmupFor`): one set at about 70% × 5 of the first work set. Warm-ups aren't logged. | Practice | A short specific warm-up is a common coaching convention. Research on how much specific warm-up sets help strength performance is mixed, so one set is a practical choice (the owner's preference), not a tested rule. |
| Rest after the warm-up set (`WARM_REST`): about 90 s before the first work set. | Practice | Common coaching advice: a warm-up set is light, so a short rest is enough, and a long one lets you cool down. Not a tested rule. |
| Off days: lighter weights on a bad day still build muscle when sets stay hard, so "Lighter weight" keeps the reps and effort and only takes weight off. | Research | Schoenfeld et al. 2017, *J Strength Cond Res* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/28834797/)): growth was similar across a wide range of loads when sets were hard |
| Adjusting the day's load to how you're performing (`offTrigger`, `w.off`) works about as well as following fixed targets. | Research | Hickmott et al. 2022, *Sports Med Open* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/35038063/)): autoregulated and fixed load prescription gave similar strength gains. It is not shown to be better, so it stays optional. |
| The off-day trigger (first 2 sets 2+ reps short), about 10% off in whole jumps, only on lifts with 2:00+ rest, and next targets aiming from the last normal session. | Practice | Conventions, not tested rules. Isolation lifts keep their weight because 10% is less than the smallest jump. |
| A lift done later in a workout, after another lift for the same muscle, completes fewer reps, so a dip there after extra earlier work isn't treated as going backwards (`markTired`, `w.tired`). | Research | Simão et al. 2012, *Sports Med* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/22292516/)): exercises done later in a session complete fewer repetitions |
| When that applies: the lift comes in under target and an earlier lift today for the same main muscle went 2+ reps over its target (extra sets count); the session is skipped for the next target and the stall check, at most once in a row. | Practice | The 2-rep threshold and once-in-a-row limit are conventions, so a real slide still shows up the next session |
| Weight jumps: 10 lbs on Smith lifts, 5 lbs elsewhere, editable per exercise (`jumpFor`). A bodyweight lift at the top of its range adds its first jump as weight (`BW+5`). | Practice | Set by the equipment, not by research |
| Estimated 1-rep max uses the Epley formula (`e1rm`). | Practice | A standard estimate. It is less accurate above about 10 reps, so use it for trends, not as a true max. |
| Generated programs train each muscle about twice a week. | Research | Pelland et al. 2025: once weekly sets are equal, frequency adds little for growth, so the split is chosen for schedule and recovery |
| People lifting under a year get at most 3 sets per exercise and 7 exercises a day. | Practice | Follows from the diminishing returns above |
| An optional 20 minute cardio card on each workout: 3 min easy, 15 min incline walk (3.0 mph, 10–12%), 2 min cool-down. | Practice | A common incline-walking routine, not a tested protocol. Easy walking adds calories burned and heart health without much leg fatigue, so it should not cut into recovery. |
| Supersets and drop sets are allowed to save time. | Practice | Treated as time-savers, not as better for growth |

## Nutrition and bodyweight

| Rule in the app | Backing | Source |
|---|---|---|
| Lean bulk: about +250 cal and 0.25–0.5 lb a week. | Research | Helms et al. 2023, *Sports Med Open* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/37914977/)): in trained lifters, 5–15% surpluses mainly sped up fat gain, not muscle or strength. Iraki et al. 2019, *Sports* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/31247944/)) suggest 0.25–0.5% of body weight a week for novice and intermediate lifters and slower for advanced ones; at 165 lb that's 0.4–0.8 lb, so the app's target sits at or below it on purpose, to keep fat gain low. |
| Cut: lose about 0.5–1% of body weight a week and keep lifting heavy. | Research | Garthe et al. 2011, *Int J Sport Nutr Exerc Metab* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/21558571/)): about 0.7% a week kept (and added) lean mass better than 1.4% |
| Protein 0.9 g/lb (about 2 g/kg); 1 g/lb on a cut. | Research | Morton et al. 2018, *Br J Sports Med* ([PubMed](https://pubmed.ncbi.nlm.nih.gov/28698222/)): benefits level off around 1.6 g/kg. The targets sit above that on purpose, as a margin. |
| Starting calories: Mifflin-St Jeor × activity, then adjusted by the weekly trend. | Practice | The equation is an estimate; the weekly weight trend is what corrects it |
| Calorie changes in ±150 steps, at most once a week (`calButton`). | Practice | Small enough to see the effect within a week or two |
| The weekly rate is a line fitted through the last 4 weeks of weigh-ins (or since the last calorie change), and calories only change when the rate is clearly outside the goal's range and the last 4 days don't decide it (`trendFit`, `weightTrend`). | Research for the noise; Practice for the method | Day-to-day body weight scatters around its trend with a standard deviation of about 0.5% of body weight (Khosla & Billewicz 1964, *Br J Nutr* 18:227–239), and Iraki et al. 2019 advise judging weight change from averages of frequent weigh-ins. With that much noise, one week against the next is mostly noise: in a simulation (165 lb, 5 weigh-ins a week, swings of 0.5% lasting a few days) it told someone gaining 0.35 lb a week to change calories about 3 weeks in 4, often in the wrong direction. The fitted, confirmed trend said "on track" about 9 weeks in 10, even with 2.5 lb water spikes, and almost never pointed the wrong way. |
| Mini-cut of 6–8 weeks after a bulk, about 5% lighter (`nextPhases`). | Practice | A convention, not a tested protocol |
| Step goal of 8,000 a day; creatine 3–5 g a day; sleep 7.5–8 hours. | General health guidance | Not re-checked against sources in this round |

## What this means

The core of the coaching (volume, effort, rest, progression, no forced deloads, bulk and cut pace, protein) follows current research. The parts marked **Practice** are reasonable defaults that a person can change, and the app's text should not present them as proven.
