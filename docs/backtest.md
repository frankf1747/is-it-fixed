# How the forecast did on past data

Before publishing any forecast, we tested it on six past weeks (ending October 11 to November 15, 2026). For each week the test used only reports and closings dated up to that day, flagged the 10% of closed problems most likely to come back, and then checked what happened in the next 30 days.

- **All closed:** the share of all closed problems that came back. Picking at random would do about this well.
- **Simple rule:** the places with the most reports in the 45 days before closing.
- **Model:** a logistic regression using recent reports, how long the problem was open, and how often that place and its neighborhood came back before.
- **We would show:** the model only if it beats the rule by 2 points or more. No forecast if fewer than 5% come back, or if neither method beats random picking by 1.4 times.

| Series | All closed | Simple rule | Model | We would show |
|---|---|---|---|---|
| nyc-heat | 58% | 85% | 84% | rule |
| nyc-rats | 5% | 10% | 9% | none |
| nyc-dumping | 11% | 40% | 43% | model |
| nyc-graffiti | 11% | 30% | 32% | model |
| nyc-lights | 11% | 23% | 21% | rule |
| nyc-potholes | 2% | 2% | - | none |
| la-dumping | 27% | 68% | 73% | model |
| la-potholes | 7% | 24% | 24% | rule |
| la-lights | 2% | 4% | 3% | none |
| chi-graffiti | 15% | 40% | 44% | model |
| chi-rats | 11% | 32% | 35% | model |
| chi-potholes | 3% | 5% | 6% | none |
| chi-dumping | 9% | 26% | 29% | model |
| chi-lights | 7% | 14% | 17% | model |
| sf-graffiti | 13% | 31% | 34% | model |
| sf-streets | 41% | 91% | 92% | rule |
| sf-lights | 5% | 17% | 18% | none |

## Where it falls short

- The simple rule is hard to beat. The model's lead is at most 5 points. It lost for New York heat, rats and streetlights and for Los Angeles streetlights, and tied for Los Angeles potholes.
- New York rats and potholes, Los Angeles streetlights, Chicago potholes and San Francisco streetlights come back too rarely to forecast, so the site shows none.
- New York graffiti rests on few flagged places, so its numbers can move a lot.
- An earlier version counted a whole street or park as one place. New York potholes then looked predictable (21% for the simple rule). With exact places only, it is 2%.
- These are past weeks from one autumn. The dated lists in `ledger/` are the real test.
- The choice between model and rule is remade every day from the latest six weeks with known answers, so it can differ from this table.

Rerun it with `cd pipeline && uv run python -m fixed.forecast backtest cache/`.
