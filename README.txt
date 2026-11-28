EDITH WEB ASSISTANT (HTML + JavaScript + JSON)
==============================================

Files
-----
index.html     The page: chat log, command box, voice and mute buttons.
script.js      Edith's logic: commands, opening websites, voice mode.
commands.json  Your settings: website names, app links, help text,
               search address and voice language.

How to run
----------
Option 1 (quickest): double-click index.html.
  Edith works, but the browser blocks reading commands.json from a file,
  so she uses the built-in list inside script.js.

Option 2 (recommended): run a small local server so commands.json is used
  and the microphone permission is remembered.
  1. Open a terminal in this folder.
  2. Run:  python -m http.server 8000
  3. Open: http://localhost:8000

Use Google Chrome or Microsoft Edge for voice mode.

Commands
--------
  open website youtube     open a site from commands.json
  open youtube             same thing
  go to github.com         open any web address
  visit / browse <site>    same thing
  open calculator          open a Windows app (see below)
  search space news        Google search
  time                     tell the time
  voice / stop voice       turn voice input on and off
  help                     list the commands
  quit                     say goodbye and stop voice mode

In voice mode, "youtube dot com" is understood as youtube.com.

Add your own websites
---------------------
Edit the "sites" section of commands.json, for example:
  "college": "https://yourcollege.edu"
Then say or type:  open college
(If you use Option 1, edit DEFAULT_CONFIG at the top of script.js instead.)

Differences from the Python version
-----------------------------------
- A web page cannot launch any program from the Start Menu. Edith can only
  open Windows apps that have a link, listed in the "apps" section
  (calculator, paint, settings, camera, clock, snipping tool, store).
  The browser may ask your permission each time.
- If nothing opens after a voice command, your browser may be blocking
  pop-ups. Allow pop-ups for this page.
- Only http and https links are opened; file:// and javascript: are refused.
