# Screenshots for each batch

`npm run shots -- <name> [--js "<async script>"] [--wait ms]` writes `shots/<name>-phone.png` (390x844, touch, DPR 2) and
`shots/<name>-desktop.png` (1280x800) and fails if the page logged a console error. `/api/*` answers 503, so every
shot is also an offline check. `shots/` is git-ignored.

Into a live run (skips the name prompt):

```
npm run shots -- run --js "const a=window.bastion; a.profile.name='Tester'; a.profile.nameSet=true; document.querySelectorAll('[role=dialog]').forEach(d=>d.closest('div')?.remove()); await a.startRun({mapId:'meadow', mode:'normal', seed:'shot-1'});"
```
