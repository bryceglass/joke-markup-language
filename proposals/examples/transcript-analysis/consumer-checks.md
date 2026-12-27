# Example consumer checks (outside the JML language)

These hand-calculated checks describe invented fixtures, not actual findings, permissions, or a normative data format.

- The authored calendar routine directs an 800 ms pause. Observed takes A and B report 550 ms and 1,050 ms; don't schedule either measured pause as a directive.
- A's audible laughter covers 2,450 of 6,500 ms (37.6923%). B's covers 1,600 of 6,500 ms (24.6154%). Both declare complete laughter review and have no documented unusable audio. Report scope and review quality; three numbers do not show a causal relationship between pause and laughter.
- A explicitly links the laugh to the punch; start minus punch end = 150 ms. Do not infer the B linkage from temporal proximity alone.
- Package's first laugh overlaps the next line envelope by 450 ms; actual voiced-speech overlap may be less. Visual capture is unavailable for the comic during 9,800–12,800 ms but audible laughter can still be present. The callback has a high-certainty original-phrase link and a low-certainty, pending tag-link suggestion; an app may trace or filter the graph without modifying the transcript.
- Duo's two speakers' line envelopes overlap by 200 ms. Laughter is explicitly absent in the 3,300–4,350 ms window, not absent everywhere else. The audience review is partial; whole-clip laughter coverage is unavailable. The visual channel is unavailable throughout. Audio dropout 7,350–8,000 ms affects both speech and audience; do not compute whole-clip word counts from incomplete/omitted text. The edit at 8,100 ms has unknown live-duration discontinuity, not a performance pause.
- The analysis tool should expose excluded time/windows, source/edition, method and any uncertain/pending observations. Unknown use permission is not authorization.

No analysis root, metric tags, numerical score, or mandatory measurement registry belongs in v0.2. Future consumers can derive reproducible measures and serialize their own results without changing JML.
