# Performance before after

Stage | Device | Runs | Minimum | Median | Maximum | TBT-ms | LCP-ms | CLS
--- | --- | --- | --- | --- | --- | --- | --- | ---
before | mobile | 2 | 47 | 53.5 | 60 | 6315.5 | 2434.0 | 0.0195
before | desktop | 2 | 60 | 75.0 | 90 | 716.0 | 589.5 | 0.001
after | mobile | 5 | 28 | 50 | 52 | 7612 | 2738 | 0.008
after | desktop | 5 | 57 | 61 | 90 | 994 | 719 | 0.001

TBT, LCP and CLS use the median. Local Lighthouse used the repository fixture with simulated public metadata. System load varied during collection and the baseline overlapped implementation. Treat the measurements as diagnostic. High blocking time warrants a quiet-machine trace before making performance claims.
