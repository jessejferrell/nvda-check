# nvda-check

A real screen reader test for public web pages: NVDA (Guidepup's portable build) reads each page in Edge, top to
bottom, and everything it says is saved, one JSON line per page. Runs only on GitHub's Windows machines
(workflow `nvda-pass`, run by hand). Inputs: `list` (a file of page addresses), `mode` (`read`: down arrow through
every item; `tab`: the Tab key only, never Enter or Space, so no form is ever sent), `cap` (most items a page).
Results download as the run's artifacts.

Lists: `jgrls.txt` (jgrls.org, 44 pages), `jgrls-forms.txt` (its forms, for `tab`).
