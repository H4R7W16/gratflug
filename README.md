# Gratflug

[![Gratflug wingsuit pilot above the Lauterbrunnen valley](docs/medien/gratflug-share.jpg)](https://h4r7w16.github.io/gratflug/)

**A browser wingsuit game for Meta Quest 3, desktop and touch.** Skim the rock walls of the Viamala, descend into the Lauterbrunnen valley, or thread two bridge arches in one flight.

[**Play Gratflug**](https://h4r7w16.github.io/gratflug/) · [**Watch the trailer**](https://h4r7w16.github.io/gratflug/trailer.html?lang=en) · [Deutsch](README.de.md)

## Fly your line

- **Gate flights and free flight.** Pick one of nine courses and take on a marked route or explore on your own. The course atlas includes real terrain and fictional landscapes.
- **Arm-controlled VR on Quest 3.** Calibrate your arms and head, try the controls in a short rehearsal, then take off. Fly at the screen with a keyboard or touch.
- **Three difficulty levels.** Start in Beginner, then try Advanced or Extreme for more direct control and steeper manoeuvres.
- **Parachute and replay.** Deploy the canopy in flight, steer it down, then watch your run in chase, orbit or automated cinematic views.

## Take a first flight

| Where | How to start |
| --- | --- |
| **Meta Quest 3** | Open the game in Meta Quest Browser and choose **Fly in VR**. Start seated and pause if you feel uncomfortable. Hold either index trigger in flight to draw a smoke trail you can watch in the replay. |
| **Desktop** | Choose **Play on screen**. Steer with the arrow keys or WASD. **V** changes view, **F** deploys the parachute, and holding **C** draws a smoke trail. |
| **Touchscreen** | Choose **Play on screen**, then drag the on-screen pad to steer. |

Start at [Silbergrat](https://h4r7w16.github.io/gratflug/?kurs=silbergrat) or jump into the [Viamala West Gully](https://h4r7w16.github.io/gratflug/?kurs=viamala&flug=frei&absprung=westrinne), [Ponts de la Caille](https://h4r7w16.github.io/gratflug/?kurs=caille) or [Oeschinensee](https://h4r7w16.github.io/gratflug/?kurs=oeschinensee). The game uses your browser language and also supports manual English and German selection.

## Feedback and source

[Report a bug or suggest an improvement](https://github.com/H4R7W16/gratflug/issues/new?template=feedback.md) · [Credits, privacy and contact](https://h4r7w16.github.io/gratflug/about.html?lang=en) · [Play on OpenAI Sites](https://gratflug.h4r7w16.chatgpt.site/)

The static game lives in `docs/`. Serve that directory locally with `python -m http.server 8080 --bind 127.0.0.1 --directory docs` and open [localhost:8080](http://localhost:8080/). Run `node --test tests/*.test.mjs` to check flight, courses, controls and replays. GitHub Pages publishes `main:/docs`.
