# Gratflug

[![Gratflug-Spielfigur über dem Lauterbrunnental](docs/medien/gratflug-share.jpg)](https://h4r7w16.github.io/gratflug/?lang=de)

**Ein Wingsuit-Spiel im Browser für Meta Quest 3, Tastatur und Touch.** Fliege knapp an den Wänden der Viamala vorbei, tauche ins Lauterbrunnental ein oder nimm zwei Brückenbögen in einem Flug.

[**Gratflug spielen**](https://h4r7w16.github.io/gratflug/?lang=de) · [**Trailer ansehen**](https://h4r7w16.github.io/gratflug/trailer.html?lang=de) · [English](README.md)

## Wähle deine Fluglinie

- **Torflug und Freiflug.** Fliege eine markierte Route oder erkunde einen der neun Kurse. Der Kursatlas enthält reale und fiktive Landschaften.
- **Armsteuerung auf der Quest 3.** Miss Arme und Kopfhaltung ein, probiere die Steuerung im kurzen Live-Tutorial und starte deinen Flug. Am Bildschirm steuerst du per Tastatur oder Touch.
- **Drei Schwierigkeitsgrade.** Beginne im Einsteigermodus. Fortgeschritten und Extrem geben dir mehr Kontrolle für steilere Manöver.
- **Fallschirm und Replay.** Ziehe und lenke den Schirm im Flug. Sieh dir danach deinen eigenen Flug in der Verfolgeransicht, mit freier Orbitkamera oder automatischer Kameraführung an.

## Starte deinen ersten Flug

| Gerät | Einstieg |
| --- | --- |
| **Meta Quest 3** | Öffne das Spiel im Meta Quest Browser und wähle **In VR fliegen**. Beginne im Sitzen und pausiere bei Unwohlsein. Halte im Flug einen Zeigefinger-Trigger für eine Rauchspur, die auch im Replay sichtbar ist. |
| **Rechner** | Wähle **Am Bildschirm fliegen**. Steuere mit den Pfeiltasten oder WASD. **V** wechselt die Ansicht, **F** zieht den Schirm. Halte **C** für eine Rauchspur. |
| **Touchscreen** | Wähle **Am Bildschirm fliegen** und ziehe auf dem eingeblendeten Steuerfeld. |

Beginne am [Silbergrat](https://h4r7w16.github.io/gratflug/?kurs=silbergrat&lang=de) oder springe direkt in die [Viamala-Westrinne](https://h4r7w16.github.io/gratflug/?kurs=viamala&flug=frei&absprung=westrinne&lang=de), an die [Ponts de la Caille](https://h4r7w16.github.io/gratflug/?kurs=caille&lang=de) oder zum [Oeschinensee](https://h4r7w16.github.io/gratflug/?kurs=oeschinensee&lang=de). Das Spiel übernimmt die Browsersprache und lässt sich manuell auf Deutsch oder Englisch stellen.

## Feedback und Quellcode

[Fehler oder Ideen melden](https://github.com/H4R7W16/gratflug/issues/new?template=feedback.md) · [Credits, Datenschutz und Kontakt](https://h4r7w16.github.io/gratflug/about.html?lang=de) · [Auf OpenAI Sites spielen](https://gratflug.h4r7w16.chatgpt.site/)

Das statische Spiel liegt unter `docs/`. Für die lokale Vorschau `python -m http.server 8080 --bind 127.0.0.1 --directory docs` ausführen und [localhost:8080](http://localhost:8080/) öffnen. `node --test tests/*.test.mjs` prüft Flug, Kurse, Steuerung und Replays. GitHub Pages veröffentlicht `main:/docs`.
