# Screenshots for each batch

`npm run shots -- <name> [--js "<async script>"] [--wait ms]` writes `shots/<name>-phone.png` (390x844, touch, DPR 2) and
`shots/<name>-desktop.png` (1280x800) and fails if the page logged a console error. `/api/*` answers 503, so every
shot is also an offline check. `shots/` is git-ignored.

Into a live run (skips the name prompt):

```
npm run shots -- run --js "const a=window.bastion; a.profile.name='Tester'; a.profile.nameSet=true; document.querySelectorAll('[role=dialog]').forEach(d=>d.closest('div')?.remove()); await a.startRun({mapId:'meadow', mode:'normal', seed:'shot-1'});"
```

Mid-wave (the running engine is `window.bastion.session.game`; storage is cleared before each pass):

```
npm run shots -- wave --js "const a=window.bastion; a.profile.nameSet=true; document.querySelectorAll('[role=dialog]').forEach(d=>d.closest('div')?.remove()); await a.startRun({mapId:'meadow', mode:'normal', seed:'shot-1'}); a.session.game.startWave(); await new Promise(r=>setTimeout(r,4000));"
```

Past the tutorial, with the keyboard (B02). A fresh profile's run is the tutorial, and the desktop pass can still find the
phone pass's saved run (the "replace your saved run?" confirm then never resolves), so clear the run keys first:

```
npm run shots -- cursor --js "const a=window.bastion; a.profile.nameSet=true; a.profile.tutorialDone=true; Object.keys(localStorage).filter(k=>k.startsWith('bastion.run')).forEach(k=>localStorage.removeItem(k)); document.querySelectorAll('[role=dialog]').forEach(d=>d.closest('div')?.remove()); await a.startRun({mapId:'meadow', mode:'normal', seed:'shot-1'}); await new Promise(r=>setTimeout(r,2500)); const k=(key)=>window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true})); k('ArrowUp'); k('1'); k('ArrowRight'); await new Promise(r=>setTimeout(r,800));"
```

Headless Chrome has no system focus, so `:focus` / `:focus-visible` rings never show in shots (a controller's focus is
also marked with `data-pad-focus`, which does). Headless Chrome also has no WebGL: switching to 3D in a shot logs a
three.js context error, so 3D shots are not part of the console-error check.
